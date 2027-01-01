// The macOS side of `engine.Host`: one window, one Metal queue, the keyboard and controllers.
// It decides nothing. Shaders, meshes, cameras and rules all arrive from Blood.
#import <AVFAudio/AVFAudio.h>
#import <AppKit/AppKit.h>
#import <GameController/GameController.h>
#include <IOKit/hid/IOHIDLib.h>
#include <IOKit/hidsystem/IOLLEvent.h>
#import <ImageIO/ImageIO.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#import <os/lock.h>
#import <os/log.h>
#include <pthread/qos.h>
#include <stdatomic.h>
#include <time.h>

#include "haptics.h"
#include "types.h"

enum {
    FRAME_COPIES = 2,
    SAMPLES = 4,
    KEY_COUNT = 128,
    PAD_CAPACITY = 4,
    JOY_CON_CAPACITY = 4,
    JOY_CON_REPORT = 0x30,
    JOY_CON_CHANGE = 0x3F,
    JOY_CON_HAT = 1 << 24,
    AUDIO_FRAMES = 3072,
    SHADE_TEXELS = 4096,
    GLOWS = 6,
    SAVES = 6
};

static const double MOST_PIXELS = 5.0e6;
// How far two fingers move for what one click of a wheel does.
static const double POINTS_PER_NOTCH = 36;
static NSWindow *window;
static CAMetalLayer *layer;
static id<MTLDevice> device;
static id<MTLCommandQueue> queue;
static id<MTLRenderPipelineState> scenePipeline, shadePipeline, holesPipeline, holesShadePipeline, ghostPipeline,
    skyPipeline, contactPipeline, brightPipeline, shrinkPipeline, growPipeline, finishPipeline;
static id<MTLDepthStencilState> depthState, behindDepthState, skyDepthState;
static id<MTLTexture> colorTarget, shapeTarget, depthTarget, sceneColor, shadeMap, contactTarget, overlay;
static id<MTLTexture> glows[GLOWS];
static NSMutableArray<id<MTLBuffer>> *batches;
static CGSize fixedSize;
static BOOL staysBehind;
static id<MTLTexture> stage;
static NSMutableArray<id<MTLBuffer>> *vertexBuffers, *indexBuffers;
static NSMutableArray<NSImage *> *pictures;
static NSMutableIndexSet *scenePictures;
static NSMutableArray<id<MTLTexture>> *paints;
static id<MTLBuffer> paintTable;
static NSUInteger mipmapped;
static id<MTLBuffer> instanceRing[FRAME_COPIES];
static NSUInteger ringIndex;
static dispatch_semaphore_t targetsFree;
static _Atomic uint64_t gpuNanoseconds;
static _Atomic bool reportedBadTime;
static NSString *shaderSource;
static uint64_t frameNumber;
enum { REFRESH_LAYER = 1, RESET_QUEUE = 2, RESET_DEVICE = 4 };
static _Atomic unsigned repairs;
static _Atomic unsigned failures;
static uint32_t forcedError, forcedFrames;
enum { SYSTEM_ASLEEP = 1, SCREENS_ASLEEP = 2, SESSION_AWAY = 4 };
static _Atomic unsigned suspended;
static NSMutableArray<GCController *> *fakePads;
// Joy-Con by the device that speaks. The one the drive script moves has none.
typedef struct {
    IOHIDDeviceRef device;
    JoyCon last;
    // Infinite for one that only speaks when something changes, for its silence means nothing.
    CFTimeInterval heard;
} JoyConSlot;
static JoyConSlot joyCons[JOY_CON_CAPACITY];
static os_unfair_lock joyConLock = OS_UNFAIR_LOCK_INIT;
static BOOL readsJoyCons;
static void listenToJoyCons(void);
static AVAudioEngine *audio;
static float stereo[AUDIO_FRAMES][2];
static _Atomic uint64_t audioWritten, audioRead;
static float audioRamp;
static uint64_t nextAudioTry;
static dispatch_queue_t pageQueue;
static os_unfair_lock pageLock = OS_UNFAIR_LOCK_INIT;
static id<MTLTexture> nextOverlay, readingPage[FRAME_COPIES];
static dispatch_block_t latestPage;
static BOOL drawingPage;
static NSString *savePath, *filmPath;
static FILE *film;
static NSString *lastError = @"";
static uint64_t keysDown[2], keysCommanded[2];
static BOOL closeRequested;
// Where the mouse is on the screen, so a window that moves under it does not count as movement.
static NSPoint mousePlace, pressPlace;
static BOOL mouseIsInside, mouseHasMoved, mouseHasPressed, mouseIsDown;
static float wheelTurned;

static uint32_t failed(NSString *what, NSError *error) {
    lastError = error ? [NSString stringWithFormat:@"%@: %@", what, error.localizedDescription] : what;
    return 0;
}

// Only the render thread replaces resources. A completion handler may still own
// any of them.
static void requestRepair(unsigned work, uint64_t number, NSString *reason) {
    atomic_store(&gpuNanoseconds, 0);
    atomic_fetch_or(&repairs, work);
    unsigned n = atomic_fetch_add(&failures, 1) + 1;
    if (n <= 3 || (n & (n - 1)) == 0) {
        os_log_error(OS_LOG_DEFAULT, "Metal frame %llu: %{public}@ (failure %u)", number, reason, n);
        fprintf(stderr, "Metal frame %llu: %s (failure %u)\n", number, reason.UTF8String, n);
    }
}

static BOOL drainFrames(int64_t timeout) {
    if (!targetsFree) return YES;
    if (dispatch_semaphore_wait(targetsFree, dispatch_time(DISPATCH_TIME_NOW, timeout))) return NO;
    dispatch_semaphore_signal(targetsFree);
    return YES;
}

static NSString *text(const uint8_t *bytes, size_t length) {
    return [[NSString alloc] initWithBytes:bytes length:length encoding:NSUTF8StringEncoding];
}

void engine_host_write(const Label *labels, size_t labelCount, const uint8_t *words, size_t wordsLength);

static uint64_t copyText(NSString *string, uint8_t *out, size_t capacity) {
    NSData *utf8 = [string dataUsingEncoding:NSUTF8StringEncoding];
    NSUInteger length = MIN(utf8.length, capacity);
    [utf8 getBytes:out length:length];
    return length;
}

uint64_t engine_host_error(uint8_t *out, size_t capacity) { return copyText(lastError, out, capacity); }

uint64_t engine_host_languages(uint8_t *out, size_t capacity) {
    @autoreleasepool {
        return copyText([NSLocale.preferredLanguages componentsJoinedByString:@","], out, capacity);
    }
}

@interface WindowEvents : NSObject <NSWindowDelegate>
@end

static NSArray<NSNotificationName> *powerEvents(void) {
    return @[
        NSWorkspaceWillSleepNotification, NSWorkspaceDidWakeNotification, NSWorkspaceScreensDidSleepNotification,
        NSWorkspaceScreensDidWakeNotification, NSWorkspaceSessionDidResignActiveNotification,
        NSWorkspaceSessionDidBecomeActiveNotification
    ];
}

static void logDisplay(NSNotification *note) {
    os_log(OS_LOG_DEFAULT, "Metal display: %{public}@", note.name);
    fprintf(stderr, "Metal display: %s\n", note.name.UTF8String);
}

// A visible Mac window keeps drawing when another app has focus. A film needs no display at all.
static BOOL mayDraw(BOOL behind, BOOL visible) { return behind || (visible && !atomic_load(&suspended)); }

@implementation WindowEvents
- (void)powerChanged:(NSNotification *)note {
    logDisplay(note);
    NSNotificationName name = note.name;
    if ([name isEqual:NSWorkspaceWillSleepNotification]) atomic_fetch_or(&suspended, SYSTEM_ASLEEP);
    if ([name isEqual:NSWorkspaceScreensDidSleepNotification]) atomic_fetch_or(&suspended, SCREENS_ASLEEP);
    if ([name isEqual:NSWorkspaceSessionDidResignActiveNotification]) atomic_fetch_or(&suspended, SESSION_AWAY);
    if ([name isEqual:NSWorkspaceDidWakeNotification]) {
        atomic_fetch_and(&suspended, ~SYSTEM_ASLEEP);
        atomic_fetch_or(&repairs, RESET_QUEUE);
    }
    if ([name isEqual:NSWorkspaceScreensDidWakeNotification]) atomic_fetch_and(&suspended, ~SCREENS_ASLEEP);
    if ([name isEqual:NSWorkspaceSessionDidBecomeActiveNotification]) atomic_fetch_and(&suspended, ~SESSION_AWAY);
    if (atomic_load(&suspended)) keepControllerHaptics(NULL);
}
- (void)displayChanged:(NSNotification *)note {
    logDisplay(note);
    if ([note.name isEqual:NSApplicationDidChangeScreenParametersNotification])
        atomic_fetch_or(&repairs, REFRESH_LAYER);
}
- (void)windowDidChangeScreen:(NSNotification *)note {
    if (!staysBehind) logDisplay(note);
}
- (void)windowDidChangeBackingProperties:(NSNotification *)note {
    if (!staysBehind) logDisplay(note);
}
- (void)windowDidChangeOcclusionState:(NSNotification *)note {
    if (!staysBehind) logDisplay(note);
}
- (BOOL)windowShouldClose:(NSWindow *)sender {
    (void)sender;
    closeRequested = YES;
    keepControllerHaptics(NULL);
    return NO;
}
// Key-up events go to whichever app has focus, so held keys would stick.
- (void)windowDidResignKey:(NSNotification *)note {
    (void)note;
    keepControllerHaptics(NULL);
    keysDown[0] = keysDown[1] = 0;
    mouseIsDown = NO;
}
@end

// AppKit brings the mouse here.
@interface PictureView : NSView
@end

@implementation PictureView
- (BOOL)acceptsFirstResponder {
    return YES;
}
// The click that brings the window forward also presses what is under it. Otherwise each return to a menu takes two.
- (BOOL)acceptsFirstMouse:(NSEvent *)event {
    (void)event;
    return YES;
}
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if (self.trackingAreas.count > 0) return;
    NSTrackingAreaOptions options = NSTrackingMouseEnteredAndExited | NSTrackingActiveAlways | NSTrackingInVisibleRect;
    [self addTrackingArea:[[NSTrackingArea alloc] initWithRect:NSZeroRect options:options owner:self userInfo:nil]];
}
- (void)follow:(NSEvent *)event {
    NSPoint place = [self.window convertPointToScreen:event.locationInWindow];
    if (!NSEqualPoints(place, mousePlace)) mouseHasMoved = YES;
    mousePlace = place;
    mouseIsInside = NSPointInRect([self convertPoint:event.locationInWindow fromView:nil], self.bounds);
}
- (void)mouseMoved:(NSEvent *)event {
    [self follow:event];
}
- (void)mouseDragged:(NSEvent *)event {
    [self follow:event];
}
- (void)mouseDown:(NSEvent *)event {
    [self follow:event];
    pressPlace = mousePlace;
    mouseHasPressed = mouseIsDown = YES;
}
- (void)mouseUp:(NSEvent *)event {
    [self follow:event];
    mouseIsDown = NO;
}
- (void)mouseEntered:(NSEvent *)event {
    (void)event;
    mouseIsInside = YES;
}
- (void)mouseExited:(NSEvent *)event {
    (void)event;
    mouseIsInside = NO;
}
- (void)scrollWheel:(NSEvent *)event {
    // What a trackpad still rolls after the fingers left would run past what they wanted.
    if (event.momentumPhase != NSEventPhaseNone) return;
    CGFloat turned = event.scrollingDeltaY;
    if (event.hasPreciseScrollingDeltas)
        wheelTurned -= turned / POINTS_PER_NOTCH;
    else if (turned != 0)
        wheelTurned -= turned > 0 ? 1 : -1;
}
@end

static WindowEvents *windowEvents;

// Exercise the notification handler without asking macOS to go to sleep.
uint32_t engine_host_display_event(uint32_t event, uint32_t visible) {
    if (!staysBehind) return 0;
    NSArray *names = powerEvents();
    if (event < names.count) [windowEvents powerChanged:[NSNotification notificationWithName:names[event] object:nil]];
    return mayDraw(NO, visible != 0);
}

typedef enum { INTO_SCENE, OVER_SCENE, INTO_SHADE, INTO_GLOW, ONTO_GLOW, INTO_CONTACT, INTO_WINDOW } Purpose;

// Set while the pipelines for pictures with holes are made.
static BOOL hasHoles;

static id<MTLRenderPipelineState> makePipeline(id<MTLLibrary> library, NSString *vertex, NSString *fragment,
                                               Purpose purpose, NSError **error) {
    MTLRenderPipelineDescriptor *wanted = [MTLRenderPipelineDescriptor new];
    wanted.vertexFunction = [library newFunctionWithName:vertex];
    if (fragment) {
        MTLFunctionConstantValues *choices = [MTLFunctionConstantValues new];
        [choices setConstantValue:&hasHoles type:MTLDataTypeBool atIndex:0];
        wanted.fragmentFunction = [library newFunctionWithName:fragment constantValues:choices error:error];
        if (!wanted.fragmentFunction) return nil;
    }
    MTLRenderPipelineColorAttachmentDescriptor *color = wanted.colorAttachments[0];
    BOOL isScene = purpose == INTO_SCENE || purpose == OVER_SCENE;
    if (isScene) {
        color.pixelFormat = MTLPixelFormatRGBA16Float;
        wanted.colorAttachments[1].pixelFormat = MTLPixelFormatRGBA16Float;
        wanted.rasterSampleCount = SAMPLES;
        if (purpose == OVER_SCENE) wanted.colorAttachments[1].writeMask = MTLColorWriteMaskNone;
    }
    if (isScene || purpose == INTO_SHADE) wanted.depthAttachmentPixelFormat = MTLPixelFormatDepth32Float;
    if (purpose == INTO_GLOW || purpose == ONTO_GLOW) color.pixelFormat = MTLPixelFormatRG11B10Float;
    if (purpose == ONTO_GLOW) {
        color.blendingEnabled = YES;
        color.sourceRGBBlendFactor = MTLBlendFactorOne;
        color.destinationRGBBlendFactor = MTLBlendFactorOne;
    }
    if (purpose == INTO_CONTACT) color.pixelFormat = MTLPixelFormatRGBA8Unorm;
    if (purpose == INTO_WINDOW) color.pixelFormat = MTLPixelFormatBGRA8Unorm;
    return [device newRenderPipelineStateWithDescriptor:wanted error:error];
}

static BOOL makePipelines(id<MTLLibrary> library, NSError **error) {
    NSString *screen = @"screen_vertex";
    scenePipeline = makePipeline(library, @"scene_vertex", @"scene_fragment", INTO_SCENE, error);
    if (!scenePipeline) return NO;
    shadePipeline = makePipeline(library, @"shade_vertex", nil, INTO_SHADE, error);
    if (!shadePipeline) return NO;
    hasHoles = YES;
    holesPipeline = makePipeline(library, @"scene_vertex", @"scene_fragment", INTO_SCENE, error);
    holesShadePipeline = makePipeline(library, @"shade_cut_vertex", @"shade_cut_fragment", INTO_SHADE, error);
    hasHoles = NO;
    if (!holesPipeline || !holesShadePipeline) return NO;
    ghostPipeline = makePipeline(library, @"ghost_vertex", @"ghost_fragment", OVER_SCENE, error);
    if (!ghostPipeline) return NO;
    skyPipeline = makePipeline(library, screen, @"sky_fragment", INTO_SCENE, error);
    if (!skyPipeline) return NO;
    contactPipeline = makePipeline(library, screen, @"contact_fragment", INTO_CONTACT, error);
    if (!contactPipeline) return NO;
    brightPipeline = makePipeline(library, screen, @"bright_fragment", INTO_GLOW, error);
    if (!brightPipeline) return NO;
    shrinkPipeline = makePipeline(library, screen, @"shrink_fragment", INTO_GLOW, error);
    if (!shrinkPipeline) return NO;
    growPipeline = makePipeline(library, screen, @"grow_fragment", ONTO_GLOW, error);
    if (!growPipeline) return NO;
    finishPipeline = makePipeline(library, screen, @"finish_fragment", INTO_WINDOW, error);
    return finishPipeline != nil;
}

void engine_host_stay_behind(void) { staysBehind = YES; }

void engine_host_rename(const uint8_t *title, size_t length) { window.title = text(title, length); }

void engine_host_set_icon(const uint8_t *path, size_t length) {
    if (staysBehind) return;
    NSURL *url = [NSURL fileURLWithPath:text(path, length)];
    // Decode the icon alongside the game's own pictures. Only AppKit's main thread changes the Dock.
    dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
      CGImageSourceRef source = CGImageSourceCreateWithURL((__bridge CFURLRef)url, NULL);
      if (!source) return;
      NSDictionary *options = @{
          (id)kCGImageSourceCreateThumbnailFromImageAlways : @YES,
          (id)kCGImageSourceThumbnailMaxPixelSize : @512,
          (id)kCGImageSourceShouldCacheImmediately : @YES
      };
      CGImageRef image = CGImageSourceCreateThumbnailAtIndex(source, 0, (__bridge CFDictionaryRef)options);
      CFRelease(source);
      if (!image) return;
      dispatch_async(dispatch_get_main_queue(), ^{
        NSApp.applicationIconImage = [[NSImage alloc] initWithCGImage:image size:NSMakeSize(256, 256)];
        CGImageRelease(image);
      });
    });
}

// Image 0 is transparent. A missing image or an id belonging only to a page reads it too.
static BOOL startPaints(void) {
    MTLTextureDescriptor *wanted = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm
                                                                                      width:1
                                                                                     height:1
                                                                                  mipmapped:NO];
    id<MTLTexture> blank = [device newTextureWithDescriptor:wanted];
    if (!blank) return NO;
    uint32_t zero = 0;
    [blank replaceRegion:MTLRegionMake2D(0, 0, 1, 1) mipmapLevel:0 withBytes:&zero bytesPerRow:sizeof zero];
    paints = [NSMutableArray arrayWithObject:blank];
    paintTable = nil;
    mipmapped = 1;
    return YES;
}

static void installLayer(void) {
    layer = [CAMetalLayer layer];
    layer.device = device;
    layer.pixelFormat = MTLPixelFormatBGRA8Unorm;
    layer.framebufferOnly = NO;
    layer.maximumDrawableCount = 3;
    layer.allowsNextDrawableTimeout = YES;
    window.contentView.layer = layer;
    window.contentView.wantsLayer = YES;
}

static void readUntilActive(void);

static void openWindow(NSString *title, uint32_t width, uint32_t height) {
    [NSApplication sharedApplication];
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable;
    window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, width, height)
                                         styleMask:style
                                           backing:NSBackingStoreBuffered
                                             defer:NO];
    windowEvents = [WindowEvents new];
    atomic_store(&suspended, 0);
    NSNotificationCenter *workspace = NSWorkspace.sharedWorkspace.notificationCenter;
    for (NSNotificationName name in powerEvents())
        [workspace addObserver:windowEvents selector:@selector(powerChanged:) name:name object:nil];
    if (!staysBehind) {
        NSArray *events = @[
            NSApplicationDidChangeScreenParametersNotification, NSApplicationDidBecomeActiveNotification,
            NSApplicationDidResignActiveNotification, NSApplicationDidHideNotification,
            NSApplicationDidUnhideNotification
        ];
        for (NSNotificationName name in events)
            [NSNotificationCenter.defaultCenter addObserver:windowEvents
                                                   selector:@selector(displayChanged:)
                                                       name:name
                                                     object:nil];
    }
    window.releasedWhenClosed = NO;
    window.delegate = windowEvents;
    window.title = title;
    window.contentMinSize = NSMakeSize(640, 400);
    window.contentView = [PictureView new];
    window.acceptsMouseMovedEvents = YES;
    [window makeFirstResponder:window.contentView];
    mousePlace = NSEvent.mouseLocation;
    installLayer();
    [window center];
    // A regular app goes to the front right here, so everything slow comes before or after, never in between.
    [NSApp setActivationPolicy:staysBehind ? NSApplicationActivationPolicyAccessory
                                           : NSApplicationActivationPolicyRegular];
    if (!staysBehind) [window makeKeyAndOrderFront:nil];
    [NSApp finishLaunching];
    // Asks macOS not to slow this app's timers or put it to sleep between frames.
    static id<NSObject> activity;
    if (!activity)
        activity =
            [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityUserInitiated | NSActivityLatencyCritical
                                                         reason:@"playing"];
    if (staysBehind) return;
    // Busy apps in the background must not hold up a frame.
    pthread_set_qos_class_self_np(QOS_CLASS_USER_INTERACTIVE, 0);
    [NSApp activate];
    readUntilActive();
}

static BOOL openMetal(void) {
    device = MTLCreateSystemDefaultDevice();
    if (!device) return failed(@"no Metal device", nil);
    if (device.argumentBuffersSupport != MTLArgumentBuffersTier2)
        return failed(@"need Tier 2 Metal argument buffers", nil);
    if (!startPaints()) return failed(@"no memory for paintings", nil);
    NSError *error = nil;
    id<MTLLibrary> library = [device newLibraryWithSource:shaderSource options:nil error:&error];
    if (!library) return failed(@"shader does not compile", error);
    if (!makePipelines(library, &error)) return failed(@"pipeline", error);
    MTLDepthStencilDescriptor *depth = [MTLDepthStencilDescriptor new];
    depth.depthCompareFunction = MTLCompareFunctionLess;
    depth.depthWriteEnabled = YES;
    depthState = [device newDepthStencilStateWithDescriptor:depth];
    depth.depthCompareFunction = MTLCompareFunctionGreater;
    depth.depthWriteEnabled = NO;
    behindDepthState = [device newDepthStencilStateWithDescriptor:depth];
    depth.depthCompareFunction = MTLCompareFunctionLessEqual;
    skyDepthState = [device newDepthStencilStateWithDescriptor:depth];
    queue = [device newCommandQueue];
    if (!queue || !depthState || !behindDepthState || !skyDepthState) return failed(@"cannot start Metal queue", nil);
    return YES;
}

static void releaseTargets(void);
static void releasePages(void);

uint32_t engine_host_open(const uint8_t *title, size_t titleLength, const uint8_t *shader, size_t shaderLength,
                          uint32_t width, uint32_t height) {
    @autoreleasepool {
        if (!drainFrames(250 * NSEC_PER_MSEC)) return failed(@"Metal still drawing", nil);
        releasePages();
        releaseTargets();
        if (windowEvents) {
            [NSWorkspace.sharedWorkspace.notificationCenter removeObserver:windowEvents];
            [NSNotificationCenter.defaultCenter removeObserver:windowEvents];
        }
        window.delegate = nil;
        [window close];
        closeRequested = NO;
        if (film) fclose(film);
        film = NULL;
        filmPath = savePath = nil;
        shaderSource = text(shader, shaderLength);
        if (!openMetal()) return 0;
        frameNumber = ringIndex = 0;
        forcedFrames = 0;
        atomic_store(&repairs, 0);
        atomic_store(&failures, 0);
        atomic_store(&gpuNanoseconds, 0);
        atomic_store(&reportedBadTime, false);
        targetsFree = dispatch_semaphore_create(1);
        pictures = [NSMutableArray new];
        scenePictures = [NSMutableIndexSet new];
        vertexBuffers = [NSMutableArray new];
        indexBuffers = [NSMutableArray new];
        batches = [NSMutableArray new];
        openWindow(text(title, titleLength), width, height);
        if (!staysBehind && !readsJoyCons) listenToJoyCons();
        engine_host_write(NULL, 0, NULL, 0);
        return 1;
    }
}

// Mesh ids start at 1, so 0 can mean failure.
uint32_t engine_host_upload(const Vertex *vertices, size_t vertexCount, const uint32_t *indices, size_t indexCount) {
    id<MTLBuffer> v = [device newBufferWithBytes:vertices
                                          length:vertexCount * sizeof *vertices
                                         options:MTLResourceStorageModeShared];
    id<MTLBuffer> i = [device newBufferWithBytes:indices
                                          length:indexCount * sizeof *indices
                                         options:MTLResourceStorageModeShared];
    if (!v || !i) return failed(@"no memory for mesh", nil);
    [vertexBuffers addObject:v];
    [indexBuffers addObject:i];
    return (uint32_t)vertexBuffers.count;
}

// Batch ids start at 1 too. 0 is the frame's own instances.
uint32_t engine_host_keep(const Instance *instances, size_t count) {
    id<MTLBuffer> batch = [device newBufferWithBytes:instances
                                              length:count * sizeof *instances
                                             options:MTLResourceStorageModeShared];
    if (!batch) return failed(@"no memory for instances", nil);
    [batches addObject:batch];
    return (uint32_t)batches.count;
}

static id<MTLTexture> paintFrom(CGImageRef image) {
    size_t width = CGImageGetWidth(image), height = CGImageGetHeight(image);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGBitmapInfo layout = kCGBitmapByteOrder32Little | (CGBitmapInfo)kCGImageAlphaPremultipliedFirst;
    CGContextRef context = CGBitmapContextCreate(NULL, width, height, 8, width * 4, space, layout);
    CGColorSpaceRelease(space);
    if (!context) return nil;
    CGContextDrawImage(context, CGRectMake(0, 0, width, height), image);
    MTLTextureDescriptor *wanted = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:MTLPixelFormatBGRA8Unorm
                                                                                      width:width
                                                                                     height:height
                                                                                  mipmapped:YES];
    id<MTLTexture> paint = [device newTextureWithDescriptor:wanted];
    [paint replaceRegion:MTLRegionMake2D(0, 0, width, height)
             mipmapLevel:0
               withBytes:CGBitmapContextGetData(context)
             bytesPerRow:width * 4];
    CGContextRelease(context);
    return paint;
}

static BOOL uploadPaint(NSImage *picture, NSUInteger index) {
    CGImageRef pixels = [picture CGImageForProposedRect:NULL context:nil hints:nil];
    id<MTLTexture> paint = pixels ? paintFrom(pixels) : nil;
    if (!paint) return NO;
    while (paints.count < index)
        [paints addObject:paints[0]];
    [paints addObject:paint];
    paintTable = nil;
    return YES;
}

// Image ids start at 1 too.
uint32_t engine_host_load_image(const uint8_t *path, size_t length, uint32_t forScene) {
    @autoreleasepool {
        NSString *name = text(path, length);
        NSImage *picture = [[NSImage alloc] initWithContentsOfFile:name];
        if (!picture.isValid) return failed([@"cannot read " stringByAppendingString:name], nil);
        if (forScene) {
            NSUInteger index = pictures.count + 1;
            if (!uploadPaint(picture, index)) return failed([@"cannot upload " stringByAppendingString:name], nil);
            [scenePictures addIndex:index];
        }
        [pictures addObject:picture];
        return (uint32_t)pictures.count;
    }
}

void engine_host_fix_size(uint32_t width, uint32_t height) { fixedSize = CGSizeMake(width, height); }

static CGSize drawnSize(void) {
    if (fixedSize.width > 0) return fixedSize;
    CGSize size = [window.contentView convertSizeToBacking:window.contentView.bounds.size];
    // The layer stretches the picture when a Retina display has more pixels than this.
    CGFloat shrink = MIN(1, sqrt(MOST_PIXELS / MAX(1, size.width * size.height)));
    return CGSizeMake(MAX(1, floor(size.width * shrink)), MAX(1, floor(size.height * shrink)));
}

static void setKey(unsigned short key, BOOL isDown) {
    if (key >= KEY_COUNT) return;
    uint64_t bit = 1ull << (key % 64);
    if (isDown)
        keysDown[key / 64] |= bit;
    else
        keysDown[key / 64] &= ~bit;
}

// Returns whether the event was a key, which AppKit must not see: no view accepts it, so it would beep.
static BOOL handleKey(NSEvent *event) {
    if (event.type == NSEventTypeFlagsChanged) {
        setKey(56, (event.modifierFlags & NX_DEVICELSHIFTKEYMASK) != 0);
        setKey(60, (event.modifierFlags & NX_DEVICERSHIFTKEYMASK) != 0);
        return NO;
    }
    if (event.type == NSEventTypeKeyUp) {
        setKey(event.keyCode, NO);
        return YES;
    }
    if (event.type != NSEventTypeKeyDown) return NO;
    BOOL isCommand = (event.modifierFlags & NSEventModifierFlagCommand) != 0;
    if (!isCommand)
        setKey(event.keyCode, YES);
    else if ([event.charactersIgnoringModifiers isEqualToString:@"q"])
        closeRequested = YES;
    else if (!event.isARepeat && event.keyCode < KEY_COUNT)
        keysCommanded[event.keyCode / 64] |= 1ull << (event.keyCode % 64);
    return YES;
}

static uint32_t joyConNumber(IOHIDDeviceRef joyCon, CFStringRef key) {
    return ((__bridge NSNumber *)IOHIDDeviceGetProperty(joyCon, key)).unsignedIntValue;
}

static void joyConCame(void *context, IOReturn result, void *sender, IOHIDDeviceRef joyCon) {
    (void)context, (void)result, (void)sender;
    NSString *address = (__bridge NSString *)IOHIDDeviceGetProperty(joyCon, CFSTR(kIOHIDSerialNumberKey));
    unsigned long long serial = 0;
    [[NSScanner scannerWithString:[address stringByReplacingOccurrencesOfString:@":" withString:@""] ?: @""]
        scanHexLongLong:&serial];
    if (!serial) serial = joyConNumber(joyCon, CFSTR(kIOHIDLocationIDKey));
    os_unfair_lock_lock(&joyConLock);
    for (int j = 0; j < JOY_CON_CAPACITY; j++) {
        if (joyCons[j].last.serial) continue;
        joyCons[j] = (JoyConSlot){
            .device = joyCon,
            .last = {.serial = serial, .product = joyConNumber(joyCon, CFSTR(kIOHIDProductIDKey))},
        };
        break;
    }
    os_unfair_lock_unlock(&joyConLock);
}

static BOOL hasOtherHalf(int slot) {
    for (int j = 0; j < JOY_CON_CAPACITY; j++)
        if (joyCons[j].last.serial && joyCons[j].last.product != joyCons[slot].last.product) return YES;
    return NO;
}

// macOS makes a pair speak all the time. The moment one half leaves, it tells the other one to speak only when
// something changes, in a shorter report with the buttons in another order.
static void joyConWent(void *context, IOReturn result, void *sender, IOHIDDeviceRef joyCon) {
    (void)context, (void)result, (void)sender;
    os_unfair_lock_lock(&joyConLock);
    for (int j = 0; j < JOY_CON_CAPACITY; j++)
        if (joyCons[j].device == joyCon) joyCons[j] = (JoyConSlot){0};
    for (int j = 0; j < JOY_CON_CAPACITY; j++)
        if (joyCons[j].heard && !hasOtherHalf(j)) joyCons[j].heard = INFINITY;
    os_unfair_lock_unlock(&joyConLock);
}

static void joyConSpoke(void *context, IOReturn result, void *sender, IOHIDReportType type, uint32_t number,
                        uint8_t *report, CFIndex length) {
    (void)context, (void)result, (void)type;
    BOOL isChange = number == JOY_CON_CHANGE;
    if ((number != JOY_CON_REPORT && !isChange) || length < 12) return;
    os_unfair_lock_lock(&joyConLock);
    for (int j = 0; j < JOY_CON_CAPACITY; j++) {
        if (joyCons[j].device != sender) continue;
        const uint8_t *stick = report + (joyCons[j].last.product == 0x2006 ? 6 : 9);
        joyCons[j].last.buttons = isChange ? report[1] | report[2] << 8 : report[3] | report[4] << 8 | report[5] << 16;
        joyCons[j].last.stick = isChange ? JOY_CON_HAT | (report[3] & 15) : stick[0] | stick[1] << 8 | stick[2] << 16;
        joyCons[j].heard = isChange || !hasOtherHalf(j) ? INFINITY : CACurrentMediaTime();
    }
    os_unfair_lock_unlock(&joyConLock);
}

// GameController joins a pair into one controller without SL and SR. HID tells them apart, joined or not, and needs no
// permission for a gamepad.
static void listenToJoyCons(void) {
    IOHIDManagerRef manager = IOHIDManagerCreate(kCFAllocatorDefault, kIOHIDOptionsTypeNone);
    IOHIDManagerSetDeviceMatchingMultiple(manager, (__bridge CFArrayRef) @[
        @{@kIOHIDVendorIDKey : @0x057E,
          @kIOHIDProductIDKey : @0x2006},
        @{@kIOHIDVendorIDKey : @0x057E,
          @kIOHIDProductIDKey : @0x2007},
    ]);
    IOHIDManagerRegisterDeviceMatchingCallback(manager, joyConCame, NULL);
    IOHIDManagerRegisterDeviceRemovalCallback(manager, joyConWent, NULL);
    IOHIDManagerRegisterInputReportCallback(manager, joyConSpoke, NULL);
    IOHIDManagerSetDispatchQueue(manager, dispatch_queue_create("engine.joy-con", DISPATCH_QUEUE_SERIAL));
    readsJoyCons = IOHIDManagerOpen(manager, kIOHIDOptionsTypeNone) == kIOReturnSuccess;
    if (readsJoyCons) IOHIDManagerActivate(manager);
}

// Reports reach a window behind others too, but only the one in front is being played.
static void readJoyCons(Snapshot *out) {
    CFTimeInterval now = CACurrentMediaTime();
    os_unfair_lock_lock(&joyConLock);
    for (int j = 0; j < JOY_CON_CAPACITY; j++) {
        if (!joyCons[j].last.serial) continue;
        BOOL isHeard = !joyCons[j].device || NSApp.isActive;
        JoyCon *joyCon = &out->joy_cons[out->joy_con_count++];
        *joyCon = joyCons[j].last;
        joyCon->silence = isHeard ? (float)(now - joyCons[j].heard) : INFINITY;
    }
    os_unfair_lock_unlock(&joyConLock);
}

static BOOL isReadAsJoyCon(GCController *controller) {
    return (readsJoyCons || staysBehind) && [controller.productCategory hasPrefix:@"Nintendo Switch Joy-Con"];
}

static Pad readPad(GCController *controller) {
    GCExtendedGamepad *gamepad = controller.extendedGamepad;
    float x = gamepad.leftThumbstick.xAxis.value + gamepad.dpad.xAxis.value;
    float y = gamepad.leftThumbstick.yAxis.value + gamepad.dpad.yAxis.value;
    return (Pad){
        .id = (uint64_t)(uintptr_t)controller,
        .stick_x = MAX(-1.0f, MIN(1.0f, x)),
        .stick_y = MAX(-1.0f, MIN(1.0f, y)),
        .buttons =
            (uint32_t)(gamepad.buttonA.isPressed | gamepad.buttonB.isPressed << 1 | gamepad.buttonX.isPressed << 2 |
                       gamepad.buttonY.isPressed << 3 | gamepad.rightShoulder.isPressed << 4 |
                       gamepad.buttonMenu.isPressed << 5 | gamepad.leftThumbstickButton.isPressed << 6 |
                       gamepad.rightThumbstickButton.isPressed << 7 | gamepad.leftShoulder.isPressed << 8),
    };
}

// A place on the screen in the pixels the picture is drawn with, whatever stretches it over the window.
static NSPoint drawnPoint(NSPoint place, CGSize drawn) {
    NSView *view = window.contentView;
    NSPoint point = [view convertPoint:[window convertPointFromScreen:place] fromView:nil];
    NSSize seen = view.bounds.size;
    return NSMakePoint(point.x / seen.width * drawn.width, (1 - point.y / seen.height) * drawn.height);
}

static Mouse readMouse(CGSize drawn) {
    NSPoint at = drawnPoint(mousePlace, drawn), pressed = drawnPoint(pressPlace, drawn);
    Mouse mouse = {.x = at.x,
                   .y = at.y,
                   .pressed_x = pressed.x,
                   .pressed_y = pressed.y,
                   .wheel = wheelTurned,
                   .is_inside = mouseIsInside,
                   .has_moved = mouseHasMoved,
                   .has_pressed = mouseHasPressed,
                   .is_down = mouseIsDown};
    mouseHasMoved = mouseHasPressed = NO;
    wheelTurned = 0;
    return mouse;
}

void engine_host_show_pointer(uint32_t isWanted) {
    static BOOL isHidden;
    BOOL mustHide = !isWanted && mouseIsInside && window.isKeyWindow;
    if (mustHide == isHidden) return;
    isHidden = mustHide;
    if (mustHide)
        [NSCursor hide];
    else
        [NSCursor unhide];
}

static BOOL readEvent(NSDate *limit) {
    NSEvent *event = [NSApp nextEventMatchingMask:NSEventMaskAny
                                        untilDate:limit
                                           inMode:NSDefaultRunLoopMode
                                          dequeue:YES];
    if (event && !handleKey(event)) [NSApp sendEvent:event];
    return event != nil;
}

// macOS tells the app that it is active with an event. Its queue is short: a mouse that moves while the game
// loads fills it in a tenth of a second, and then macOS throws everything away, that event too. So read it
// before loading. Somebody who goes to another app meanwhile keeps it in front, and the game goes on without.
static void readUntilActive(void) {
    NSDate *limit = [NSDate dateWithTimeIntervalSinceNow:1];
    while (!NSApp.isActive && limit.timeIntervalSinceNow > 0)
        readEvent(limit);
}

void engine_host_poll(Snapshot *out) {
    @autoreleasepool {
        while (readEvent(nil)) {
        }
        *out = (Snapshot){.keys = {keysDown[0], keysDown[1]},
                          .close_requested = closeRequested,
                          .commanded = {keysCommanded[0], keysCommanded[1]}};
        keysCommanded[0] = keysCommanded[1] = 0;
        for (GCController *controller in [(fakePads ?: @[]) arrayByAddingObjectsFromArray:GCController.controllers]) {
            if (out->pad_count == PAD_CAPACITY) break;
            if (controller.extendedGamepad && !isReadAsJoyCon(controller))
                out->pads[out->pad_count++] = readPad(controller);
        }
        readJoyCons(out);
        CGSize size = drawnSize();
        out->width = (uint32_t)size.width;
        out->height = (uint32_t)size.height;
        if (window) out->mouse = readMouse(size);
    }
}

// The terminal-only inventory never owns a window. Both frameworks deliver devices asynchronously.
void engine_host_discover_controllers(void) {
    @autoreleasepool {
        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyProhibited];
        [NSApp finishLaunching];
        listenToJoyCons();
        (void)GCController.controllers;
        [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:3]];
    }
}

uint32_t engine_host_check_vibration(Snapshot *out, uint64_t left, uint64_t right, uint32_t report) {
    @autoreleasepool {
        BOOL active = NSApp.isActive && !staysBehind && !atomic_load(&suspended) && !closeRequested;
        BOOL ready = active && window.isKeyWindow;
        if (report && window) {
            static NSString *last;
            NSString *reason = !active  ? @"The controller check is inactive. Bring it to the front."
                               : !ready ? @"Click the controller window to give it focus."
                                        : nil;
            if (reason && reason != last) fprintf(stderr, "%s\n", reason.UTF8String);
            last = reason;
        }
        matchControllerHaptics(out, left, right, ready, report != 0);
        return ready;
    }
}

static id<MTLTexture> makeTarget(MTLPixelFormat format, CGSize size, NSUInteger samples, MTLStorageMode storage) {
    MTLTextureDescriptor *wanted = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:format
                                                                                      width:(NSUInteger)size.width
                                                                                     height:(NSUInteger)size.height
                                                                                  mipmapped:NO];
    wanted.textureType = samples > 1 ? MTLTextureType2DMultisample : MTLTextureType2D;
    wanted.sampleCount = samples;
    wanted.usage = MTLTextureUsageRenderTarget | (storage == MTLStorageModeMemoryless ? 0 : MTLTextureUsageShaderRead);
    wanted.storageMode = storage;
    return [device newTextureWithDescriptor:wanted];
}

static void releaseTargets(void) {
    colorTarget = depthTarget = shapeTarget = sceneColor = stage = shadeMap = contactTarget = nil;
    for (int g = 0; g < GLOWS; g++)
        glows[g] = nil;
    for (int i = 0; i < FRAME_COPIES; i++)
        instanceRing[i] = nil;
}

static BOOL fitTargets(CGSize size) {
    layer.contentsScale = window.backingScaleFactor;
    layer.drawableSize = size;
    if (!shadeMap) {
        CGSize shade = CGSizeMake(SHADE_TEXELS, SHADE_TEXELS);
        shadeMap = makeTarget(MTLPixelFormatDepth32Float, shade, 1, MTLStorageModePrivate);
    }
    if (sceneColor.width == size.width && sceneColor.height == size.height) return YES;
    colorTarget = makeTarget(MTLPixelFormatRGBA16Float, size, SAMPLES, MTLStorageModeMemoryless);
    depthTarget = makeTarget(MTLPixelFormatDepth32Float, size, SAMPLES, MTLStorageModeMemoryless);
    shapeTarget = makeTarget(MTLPixelFormatRGBA16Float, size, SAMPLES, MTLStorageModePrivate);
    sceneColor = makeTarget(MTLPixelFormatRGBA16Float, size, 1, MTLStorageModePrivate);
    if (staysBehind) stage = makeTarget(MTLPixelFormatBGRA8Unorm, size, 1, MTLStorageModePrivate);
    CGSize half = CGSizeMake(MAX(1, floor(size.width / 2)), MAX(1, floor(size.height / 2)));
    contactTarget = makeTarget(MTLPixelFormatRGBA8Unorm, half, 1, MTLStorageModePrivate);
    for (int g = 0; g < GLOWS; g++) {
        glows[g] = makeTarget(MTLPixelFormatRG11B10Float, half, 1, MTLStorageModePrivate);
        if (!glows[g]) return NO;
        half = CGSizeMake(MAX(1, floor(half.width / 2)), MAX(1, floor(half.height / 2)));
    }
    return shadeMap && colorTarget && depthTarget && shapeTarget && sceneColor && contactTarget &&
           (!staysBehind || stage);
}

static id<MTLBuffer> instancesForFrame(const Instance *instances, size_t count) {
    NSUInteger length = MAX(count, 1) * sizeof *instances;
    if (instanceRing[ringIndex].length < length) {
        instanceRing[ringIndex] = [device newBufferWithLength:length * 2 options:MTLResourceStorageModeShared];
    }
    if (!instanceRing[ringIndex]) return nil;
    if (count) memcpy(instanceRing[ringIndex].contents, instances, count * sizeof *instances);
    return instanceRing[ringIndex];
}

typedef enum { SHADES, HOLED_SHADES, SOLIDS, GHOSTS, HOLED } Kind;

static BOOL isKind(const Draw *draw, Kind kind) {
    switch (kind) {
    case SHADES:
        return draw->shades && draw->holes != 1;
    case HOLED_SHADES:
        return draw->shades && draw->holes == 1;
    case SOLIDS:
        return !draw->holes && !draw->ghosts;
    case GHOSTS:
        return draw->ghosts != 0;
    case HOLED:
        return draw->holes != 0;
    }
}

static void encodeDraws(id<MTLRenderCommandEncoder> encoder, id<MTLBuffer> instances, const Draw *draws, size_t count,
                        Kind kind) {
    for (size_t d = 0; d < count; d++) {
        if (!isKind(&draws[d], kind)) continue;
        id<MTLBuffer> indices = indexBuffers[draws[d].mesh - 1];
        id<MTLBuffer> batch = draws[d].batch ? batches[draws[d].batch - 1] : instances;
        [encoder setVertexBuffer:vertexBuffers[draws[d].mesh - 1] offset:0 atIndex:0];
        [encoder setVertexBuffer:batch offset:draws[d].first * sizeof(Instance) atIndex:1];
        [encoder drawIndexedPrimitives:MTLPrimitiveTypeTriangle
                            indexCount:indices.length / sizeof(uint32_t)
                             indexType:MTLIndexTypeUInt32
                           indexBuffer:indices
                     indexBufferOffset:0
                         instanceCount:draws[d].count];
    }
}

// Apple Silicon uses the same layout for a Tier 2 argument buffer as an array of MTLResourceID.
// Replace the table when images arrive. A command in flight can still be reading its predecessor.
static BOOL preparePaints(void) {
    if (paintTable) return YES;
    paintTable = [device newBufferWithLength:paints.count * sizeof(MTLResourceID) options:MTLResourceStorageModeShared];
    if (!paintTable) return NO;
    MTLResourceID *ids = paintTable.contents;
    for (NSUInteger p = 0; p < paints.count; p++)
        ids[p] = paints[p].gpuResourceID;
    return YES;
}

static void givePaints(id<MTLRenderCommandEncoder> encoder) {
    [encoder setFragmentBuffer:paintTable offset:0 atIndex:3];
    uint32_t count = (uint32_t)paints.count;
    [encoder setFragmentBytes:&count length:sizeof count atIndex:4];
    for (id<MTLTexture> paint in paints)
        [encoder useResource:paint usage:MTLResourceUsageRead stages:MTLRenderStageFragment];
}

static BOOL encodeShade(id<MTLCommandBuffer> commands, const Frame *frame, id<MTLBuffer> instances, const Draw *draws,
                        size_t count) {
    MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
    pass.depthAttachment.texture = shadeMap;
    pass.depthAttachment.loadAction = MTLLoadActionClear;
    pass.depthAttachment.storeAction = MTLStoreActionStore;
    pass.depthAttachment.clearDepth = 1;
    id<MTLRenderCommandEncoder> encoder = [commands renderCommandEncoderWithDescriptor:pass];
    if (!encoder) return NO;
    [encoder setRenderPipelineState:shadePipeline];
    [encoder setDepthStencilState:depthState];
    [encoder setDepthBias:1 slopeScale:2 clamp:0.01f];
    [encoder setDepthClipMode:MTLDepthClipModeClamp];
    [encoder setVertexBytes:frame length:sizeof *frame atIndex:2];
    encodeDraws(encoder, instances, draws, count, SHADES);
    [encoder setRenderPipelineState:holesShadePipeline];
    givePaints(encoder);
    encodeDraws(encoder, instances, draws, count, HOLED_SHADES);
    [encoder endEncoding];
    return YES;
}

static BOOL encodeScene(id<MTLCommandBuffer> commands, const Frame *frame, id<MTLBuffer> instances, const Draw *draws,
                        size_t count) {
    MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
    pass.colorAttachments[0].texture = colorTarget;
    pass.colorAttachments[0].resolveTexture = sceneColor;
    pass.colorAttachments[0].loadAction = MTLLoadActionDontCare;
    pass.colorAttachments[0].storeAction = MTLStoreActionMultisampleResolve;
    pass.colorAttachments[1].texture = shapeTarget;
    pass.colorAttachments[1].loadAction = MTLLoadActionDontCare;
    pass.colorAttachments[1].storeAction = MTLStoreActionStore;
    pass.depthAttachment.texture = depthTarget;
    pass.depthAttachment.loadAction = MTLLoadActionClear;
    pass.depthAttachment.storeAction = MTLStoreActionDontCare;
    pass.depthAttachment.clearDepth = 1;
    id<MTLRenderCommandEncoder> encoder = [commands renderCommandEncoderWithDescriptor:pass];
    if (!encoder) return NO;
    [encoder setRenderPipelineState:scenePipeline];
    [encoder setDepthStencilState:depthState];
    [encoder setFrontFacingWinding:MTLWindingCounterClockwise];
    [encoder setCullMode:MTLCullModeBack];
    [encoder setVertexBytes:frame length:sizeof *frame atIndex:2];
    [encoder setFragmentBytes:frame length:sizeof *frame atIndex:2];
    givePaints(encoder);
    [encoder setFragmentTexture:shadeMap atIndex:0];
    encodeDraws(encoder, instances, draws, count, SOLIDS);
    // Before the carriers themselves, which then cover every stripe that a wall does not.
    [encoder setRenderPipelineState:ghostPipeline];
    [encoder setDepthStencilState:behindDepthState];
    encodeDraws(encoder, instances, draws, count, GHOSTS);
    [encoder setRenderPipelineState:scenePipeline];
    [encoder setDepthStencilState:depthState];
    encodeDraws(encoder, instances, draws, count, GHOSTS);
    [encoder setRenderPipelineState:holesPipeline];
    encodeDraws(encoder, instances, draws, count, HOLED);
    [encoder setRenderPipelineState:skyPipeline];
    [encoder setDepthStencilState:skyDepthState];
    [encoder setCullMode:MTLCullModeNone];
    [encoder drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
    [encoder endEncoding];
    return YES;
}

// Fills `into` with one triangle that reads the textures in `from`.
static BOOL encodeScreen(id<MTLCommandBuffer> commands, id<MTLRenderPipelineState> pipeline, const Frame *frame,
                         id<MTLTexture> into, BOOL keeps, NSArray<id<MTLTexture>> *from) {
    MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
    pass.colorAttachments[0].texture = into;
    pass.colorAttachments[0].loadAction = keeps ? MTLLoadActionLoad : MTLLoadActionDontCare;
    pass.colorAttachments[0].storeAction = MTLStoreActionStore;
    id<MTLRenderCommandEncoder> encoder = [commands renderCommandEncoderWithDescriptor:pass];
    if (!encoder) return NO;
    [encoder setRenderPipelineState:pipeline];
    [encoder setFragmentBytes:frame length:sizeof *frame atIndex:2];
    for (NSUInteger t = 0; t < from.count; t++)
        [encoder setFragmentTexture:from[t] atIndex:t];
    [encoder drawPrimitives:MTLPrimitiveTypeTriangle vertexStart:0 vertexCount:3];
    [encoder endEncoding];
    return YES;
}

static BOOL writePng(id<MTLBuffer> pixels, NSUInteger width, NSUInteger height, NSString *path) {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGBitmapInfo layout = kCGBitmapByteOrder32Little | (CGBitmapInfo)kCGImageAlphaNoneSkipFirst;
    CGContextRef context = CGBitmapContextCreate(pixels.contents, width, height, 8, width * 4, space, layout);
    CGColorSpaceRelease(space);
    if (!context) return NO;
    CGImageRef image = CGBitmapContextCreateImage(context);
    CGContextRelease(context);
    if (!image) return NO;
    CFURLRef url = (__bridge CFURLRef)[NSURL fileURLWithPath:path];
    CGImageDestinationRef file =
        CGImageDestinationCreateWithURL(url, (__bridge CFStringRef)UTTypePNG.identifier, 1, NULL);
    if (file) CGImageDestinationAddImage(file, image, NULL);
    BOOL written = file && CGImageDestinationFinalize(file);
    if (file) CFRelease(file);
    CGImageRelease(image);
    return written;
}

// Compressing a picture takes longer than drawing it, so other threads do that, a few at a time.
static uint32_t savePng(id<MTLBuffer> pixels, NSUInteger width, NSUInteger height, NSString *path) {
    static dispatch_semaphore_t room;
    static dispatch_group_t writing;
    static _Atomic(bool) hasFailed;
    static dispatch_once_t once;
    dispatch_once(&once, ^{
      room = dispatch_semaphore_create(SAVES);
      writing = dispatch_group_create();
      atexit_b(^{
        dispatch_group_wait(writing, DISPATCH_TIME_FOREVER);
        if (atomic_load(&hasFailed)) _Exit(1);
      });
    });
    dispatch_semaphore_wait(room, DISPATCH_TIME_FOREVER);
    dispatch_group_async(writing, dispatch_get_global_queue(QOS_CLASS_USER_INITIATED, 0), ^{
      @autoreleasepool {
          if (!writePng(pixels, width, height, path)) {
              fprintf(stderr, "cannot write %s\n", path.UTF8String);
              atomic_store(&hasFailed, true);
          }
      }
      dispatch_semaphore_signal(room);
    });
    return atomic_load(&hasFailed) ? failed(@"cannot write a picture", nil) : 1;
}

// Adds a picture to the end of one file or pipe as bare BGRA rows, for an encoder to read.
static uint32_t saveRaw(id<MTLBuffer> pixels, NSUInteger width, NSUInteger height, NSString *path) {
    if (![filmPath isEqualToString:path]) {
        if (film) fclose(film);
        film = fopen(path.fileSystemRepresentation, "wb");
        filmPath = film ? path : nil;
    }
    BOOL isWritten = film && fwrite(pixels.contents, width * 4, height, film) == height && fflush(film) == 0;
    return isWritten ? 1 : failed([@"cannot write " stringByAppendingString:path], nil);
}

static NSColor *colorFrom(const blood_f32x4 *c) {
    return [NSColor colorWithSRGBRed:(*c)[0] green:(*c)[1] blue:(*c)[2] alpha:(*c)[3]];
}

static NSFont *fontFor(uint32_t face, CGFloat size) {
    NSFont *plain = [NSFont systemFontOfSize:size weight:face == 1 ? NSFontWeightHeavy : NSFontWeightSemibold];
    if (face == 2) return [NSFont fontWithName:@"Noteworthy-Bold" size:size] ?: plain;
    NSFontDescriptor *round = [plain.fontDescriptor fontDescriptorWithDesign:NSFontDescriptorSystemDesignRounded];
    return [NSFont fontWithDescriptor:round size:size] ?: plain;
}

// The symbol of "@a", "@b", "@x", "@y", "@lb", "@rb", "@stick", "@menu", "@left" or "@right" on the controller in use,
// so a cross shows as a cross and a shoulder as L1. "@:" comes before a symbol that is already chosen.
static NSImage *padSymbol(NSString *name, CGFloat size, NSColor *ink) {
    GCController *controller = GCController.current;
    if (!controller.extendedGamepad || isReadAsJoyCon(controller)) controller = nil;
    for (GCController *other in GCController.controllers)
        if (!controller && other.extendedGamepad && !isReadAsJoyCon(other)) controller = other;
    GCExtendedGamepad *pad = controller.extendedGamepad;
    NSDictionary<NSString *, NSString *> *plain = @{
        @"@a" : @"a.circle.fill",
        @"@b" : @"b.circle.fill",
        @"@x" : @"x.circle.fill",
        @"@y" : @"y.circle.fill",
        @"@lb" : @"lb.button.roundedbottom.horizontal.fill",
        @"@rb" : @"rb.button.roundedbottom.horizontal.fill",
        @"@stick" : @"l.joystick.fill",
        @"@menu" : @"line.3.horizontal.circle.fill",
        @"@left" : @"l.joystick.press.down.fill",
        @"@right" : @"r.joystick.press.down.fill",
    };
    GCControllerElement *element = [name isEqualToString:@"@a"]       ? pad.buttonA
                                   : [name isEqualToString:@"@b"]     ? pad.buttonB
                                   : [name isEqualToString:@"@x"]     ? pad.buttonX
                                   : [name isEqualToString:@"@y"]     ? pad.buttonY
                                   : [name isEqualToString:@"@lb"]    ? pad.leftShoulder
                                   : [name isEqualToString:@"@rb"]    ? pad.rightShoulder
                                   : [name isEqualToString:@"@stick"] ? pad.leftThumbstick
                                   : [name isEqualToString:@"@left"]  ? pad.leftThumbstickButton
                                   : [name isEqualToString:@"@right"] ? pad.rightThumbstickButton
                                                                      : pad.buttonMenu;
    NSString *symbol = [name hasPrefix:@"@:"] ? [name substringFromIndex:2] : element.sfSymbolsName ?: plain[name];
    NSImageSymbolConfiguration *look = [NSImageSymbolConfiguration configurationWithPointSize:size
                                                                                       weight:NSFontWeightBold];
    look =
        [look configurationByApplyingConfiguration:[NSImageSymbolConfiguration configurationWithHierarchicalColor:ink]];
    NSImage *image = [NSImage imageWithSystemSymbolName:symbol accessibilityDescription:nil]
                         ?: [NSImage imageWithSystemSymbolName:plain[name] accessibilityDescription:nil];
    return [image imageWithSymbolConfiguration:look];
}

// A key or button in its owner's colour, as an image that flows with the words.
static NSAttributedString *keycap(NSString *name, unichar owner, CGFloat size) {
    NSColor *ink = [NSColor colorWithSRGBRed:0.17 green:0.13 blue:0.27 alpha:1];
    NSColor *coral = [NSColor colorWithSRGBRed:0.97 green:0.55 blue:0.45 alpha:1];
    NSColor *teal = [NSColor colorWithSRGBRed:0.38 green:0.78 blue:0.78 alpha:1];
    NSColor *fill = owner == '0' ? coral : owner == '1' ? teal : NSColor.whiteColor;
    NSDictionary *style = @{NSFontAttributeName : fontFor(1, size * 0.82), NSForegroundColorAttributeName : ink};
    NSImage *symbol = [name hasPrefix:@"@"] ? padSymbol(name, size * 1.05, ink) : nil;
    NSSize words = symbol ? symbol.size : [name sizeWithAttributes:style];
    CGFloat height = ceil(size * 1.5), width = MAX(height, ceil(words.width + size * 0.8)), line = MAX(1, size * 0.09);
    NSImage *image = [NSImage imageWithSize:NSMakeSize(width, height)
                                    flipped:YES
                             drawingHandler:^BOOL(NSRect box) {
                               NSRect cap = NSInsetRect(box, line, line);
                               [ink setFill];
                               [[NSBezierPath bezierPathWithRoundedRect:cap xRadius:size * 0.36
                                                                yRadius:size * 0.36] fill];
                               NSRect top = NSInsetRect(cap, line, line);
                               top.size.height -= size * 0.12;
                               [fill setFill];
                               [[NSBezierPath bezierPathWithRoundedRect:top xRadius:size * 0.28
                                                                yRadius:size * 0.28] fill];
                               NSPoint corner = NSMakePoint((width - words.width) / 2, NSMidY(top) - words.height / 2);
                               if (symbol)
                                   [symbol drawInRect:(NSRect){corner, words}
                                             fromRect:NSZeroRect
                                            operation:NSCompositingOperationSourceOver
                                             fraction:1
                                       respectFlipped:YES
                                                hints:nil];
                               else
                                   [name drawAtPoint:corner withAttributes:style];
                               return YES;
                             }];
    NSTextAttachment *attachment = [NSTextAttachment new];
    attachment.image = image;
    attachment.bounds = NSMakeRect(0, -size * 0.42, width, height);
    return [NSAttributedString attributedStringWithAttachment:attachment];
}

static NSAttributedString *styled(const Label *label, NSString *words, NSDictionary *style) {
    NSMutableAttributedString *all = [NSMutableAttributedString new];
    NSScanner *scanner = [NSScanner scannerWithString:words];
    scanner.charactersToBeSkipped = nil;
    while (!scanner.isAtEnd) {
        NSString *run = nil, *key = nil;
        if ([scanner scanUpToString:@"[" intoString:&run])
            [all appendAttributedString:[[NSAttributedString alloc] initWithString:run attributes:style]];
        BOOL isKey = [scanner scanString:@"[" intoString:nil] && [scanner scanUpToString:@"]" intoString:&key];
        [scanner scanString:@"]" intoString:nil];
        if (isKey && key.length > 2)
            [all appendAttributedString:keycap([key substringFromIndex:2], [key characterAtIndex:0], label->size)];
    }
    [all addAttribute:NSParagraphStyleAttributeName
                value:style[NSParagraphStyleAttributeName]
                range:NSMakeRange(0, all.length)];
    return all;
}

static void drawPanel(const Label *label, NSRect box) {
    CGFloat radius = label->shape[0], line = label->shape[1];
    if (label->shape[2] > 0) {
        [[NSColor colorWithSRGBRed:0.10 green:0.07 blue:0.20 alpha:0.35] setFill];
        NSRect under = NSOffsetRect(NSInsetRect(box, -line, -line), 0, label->shape[2]);
        [[NSBezierPath bezierPathWithRoundedRect:under xRadius:radius + line yRadius:radius + line] fill];
    }
    NSBezierPath *outer = [NSBezierPath bezierPathWithRoundedRect:NSInsetRect(box, -line, -line)
                                                          xRadius:radius + line
                                                          yRadius:radius + line];
    [colorFrom(&label->border) setFill];
    [outer fill];
    [colorFrom(&label->panel) setFill];
    [[NSBezierPath bezierPathWithRoundedRect:box xRadius:radius yRadius:radius] fill];
}

static void drawLabel(const Label *label, NSString *words) {
    NSRect box = NSMakeRect(label->rect[0], label->rect[1], label->rect[2], label->rect[3]);
    [NSGraphicsContext saveGraphicsState];
    if (label->shape[3] != 0) {
        NSAffineTransform *tilt = [NSAffineTransform transform];
        [tilt translateXBy:NSMidX(box) yBy:NSMidY(box)];
        [tilt rotateByDegrees:label->shape[3]];
        [tilt translateXBy:-NSMidX(box) yBy:-NSMidY(box)];
        [tilt concat];
    }
    if (label->picture > 0) {
        [pictures[label->picture - 1] drawInRect:box
                                        fromRect:NSZeroRect
                                       operation:NSCompositingOperationSourceOver
                                        fraction:1
                                  respectFlipped:YES
                                           hints:nil];
        [NSGraphicsContext restoreGraphicsState];
        return;
    }
    NSMutableParagraphStyle *lines = [NSMutableParagraphStyle new];
    lines.alignment = label->align == 1 ? NSTextAlignmentLeft : NSTextAlignmentCenter;
    NSMutableDictionary *style = [@{
        NSFontAttributeName : fontFor(label->face, label->size),
        NSForegroundColorAttributeName : colorFrom(&label->color),
        NSParagraphStyleAttributeName : lines,
    } mutableCopy];
    NSStringDrawingOptions wrap = NSStringDrawingUsesLineFragmentOrigin;
    NSAttributedString *text = styled(label, words, style);
    // A hugging panel keeps paper on both sides of the words, so they wrap before its edge.
    CGFloat paper = label->align == 2 ? label->size * 2.2 : 0;
    // Small letters run wider than the count they were given room by. A row that only just misses takes some paper.
    CGFloat spare = box.size.width - ceil(text.size.width);
    if (spare < paper && spare >= label->size * 1.6) paper = spare;
    CGFloat room = box.size.width - paper;
    NSSize size = [text boundingRectWithSize:NSMakeSize(room, box.size.height) options:wrap].size;
    if (label->panel[3] > 0) {
        NSRect panel = box;
        if (label->align == 2) {
            CGFloat wide = MIN(box.size.width, ceil(size.width) + paper);
            panel = NSMakeRect(NSMidX(box) - wide / 2, box.origin.y, wide, box.size.height);
        }
        drawPanel(label, panel);
    }
    CGFloat height = ceil(size.height);
    NSRect place = NSMakeRect(box.origin.x + paper / 2, box.origin.y + (box.size.height - height) / 2, room, height);
    // Letters without a panel get a drawn outline and a drop, so they read over any picture.
    if (label->panel[3] == 0 && label->shape[1] > 0) {
        style[NSForegroundColorAttributeName] = colorFrom(&label->border);
        style[NSStrokeColorAttributeName] = colorFrom(&label->border);
        style[NSStrokeWidthAttributeName] = @(-label->shape[1] / label->size * 200);
        NSAttributedString *outline = styled(label, words, style);
        [outline drawWithRect:NSOffsetRect(place, 0, label->shape[2]) options:wrap];
        [outline drawWithRect:place options:wrap];
    }
    [text drawWithRect:place options:wrap];
    [NSGraphicsContext restoreGraphicsState];
}

static void takePage(void) {
    os_unfair_lock_lock(&pageLock);
    if (nextOverlay) overlay = nextOverlay;
    nextOverlay = nil;
    readingPage[ringIndex] = overlay;
    os_unfair_lock_unlock(&pageLock);
}

// At most one page per frame in flight, one on display, one ready and one being drawn.
enum { PAGES = FRAME_COPIES + 3 };
static id<MTLTexture> pages[PAGES];
static CGContextRef canvas;

static void waitForPage(void) {
    if (pageQueue)
        dispatch_sync(pageQueue, ^{
                      });
}

static void releasePages(void) {
    waitForPage();
    overlay = nextOverlay = nil;
    for (int p = 0; p < PAGES; p++)
        pages[p] = nil;
    for (int i = 0; i < FRAME_COPIES; i++)
        readingPage[i] = nil;
    if (canvas) CGContextRelease(canvas);
    canvas = NULL;
}

static BOOL pageInUse(id<MTLTexture> page) {
    if (page == overlay || page == nextOverlay) return YES;
    for (int i = 0; i < FRAME_COPIES; i++)
        if (page == readingPage[i]) return YES;
    return NO;
}

static id<MTLTexture> pageForWriting(CGSize size) {
    os_unfair_lock_lock(&pageLock);
    int p = 0;
    while (p < PAGES && pages[p] && pageInUse(pages[p]))
        p++;
    os_unfair_lock_unlock(&pageLock);
    if (p == PAGES) return nil;
    if (!pages[p]) pages[p] = makeTarget(MTLPixelFormatBGRA8Unorm, size, 1, MTLStorageModeShared);
    return pages[p];
}

static CGContextRef clearCanvas(size_t width, size_t height) {
    BOOL fits = canvas && CGBitmapContextGetWidth(canvas) == width && CGBitmapContextGetHeight(canvas) == height;
    if (fits) {
        memset(CGBitmapContextGetData(canvas), 0, CGBitmapContextGetBytesPerRow(canvas) * height);
        return canvas;
    }
    if (canvas) CGContextRelease(canvas);
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGBitmapInfo layout = kCGBitmapByteOrder32Little | (CGBitmapInfo)kCGImageAlphaPremultipliedFirst;
    canvas = CGBitmapContextCreate(NULL, width, height, 8, width * 4, space, layout);
    CGColorSpaceRelease(space);
    if (!canvas) return NULL;
    CGContextTranslateCTM(canvas, 0, height);
    CGContextScaleCTM(canvas, 1, -1);
    for (int p = 0; p < PAGES; p++)
        pages[p] = nil;
    return canvas;
}

static void drawPage(const Label *labels, size_t labelCount, const uint8_t *words, CGSize size) {
    @autoreleasepool {
        if (!labelCount) {
            os_unfair_lock_lock(&pageLock);
            nextOverlay = paints.firstObject;
            os_unfair_lock_unlock(&pageLock);
            return;
        }
        size_t width = (size_t)size.width, height = (size_t)size.height;
        CGContextRef context = clearCanvas(width, height);
        id<MTLTexture> drawn = pageForWriting(size);
        if (!context || !drawn) {
            requestRepair(RESET_QUEUE, 0, @"no memory for a page");
            return;
        }
        NSGraphicsContext.currentContext = [NSGraphicsContext graphicsContextWithCGContext:context flipped:YES];
        for (size_t i = 0; i < labelCount; i++)
            drawLabel(&labels[i], text(words + labels[i].start, labels[i].length));
        NSGraphicsContext.currentContext = nil;
        [drawn replaceRegion:MTLRegionMake2D(0, 0, width, height)
                 mipmapLevel:0
                   withBytes:CGBitmapContextGetData(context)
                 bytesPerRow:width * 4];
        os_unfair_lock_lock(&pageLock);
        nextOverlay = drawn;
        os_unfair_lock_unlock(&pageLock);
    }
}

// A page can take longer than a frame. Keep only the most recent request while one is drawing.
static void drawLatestPage(void) {
    for (;;) {
        os_unfair_lock_lock(&pageLock);
        dispatch_block_t draw = latestPage;
        os_unfair_lock_unlock(&pageLock);
        draw();
        os_unfair_lock_lock(&pageLock);
        BOOL finished = latestPage == draw;
        drawingPage = !finished;
        os_unfair_lock_unlock(&pageLock);
        if (finished) return;
    }
}

void engine_host_write(const Label *labels, size_t labelCount, const uint8_t *words, size_t wordsLength) {
    @autoreleasepool {
        CGSize size = drawnSize();
        NSData *keptLabels = [NSData dataWithBytes:labels length:labelCount * sizeof *labels];
        NSData *keptWords = [NSData dataWithBytes:words length:wordsLength];
        dispatch_block_t draw = ^{
          drawPage(keptLabels.bytes, labelCount, keptWords.bytes, size);
        };
        if (!pageQueue) {
            dispatch_queue_attr_t behind =
                dispatch_queue_attr_make_with_qos_class(DISPATCH_QUEUE_SERIAL, QOS_CLASS_USER_INITIATED, 0);
            pageQueue = dispatch_queue_create("page", behind);
        }
        os_unfair_lock_lock(&pageLock);
        latestPage = draw;
        BOOL start = !drawingPage;
        drawingPage = YES;
        os_unfair_lock_unlock(&pageLock);
        if (!start) return;
        dispatch_block_t render = ^{
          drawLatestPage();
        };
        if (!overlay)
            dispatch_sync(pageQueue, render);
        else
            dispatch_async(pageQueue, render);
    }
}

// The game writes interleaved frames. The device reads the two channels separately.
// While running, only the consumer touches audioRamp. Ease out if a late frame drains the queue.
static void readAudio(AVAudioFrameCount count, AudioBufferList *output) {
    float *left = output->mBuffers[0].mData, *right = output->mBuffers[1].mData;
    uint64_t at = atomic_load_explicit(&audioRead, memory_order_relaxed);
    uint64_t end = atomic_load_explicit(&audioWritten, memory_order_acquire);
    for (AVAudioFrameCount i = 0; i < count; ++i) {
        if (at == end) {
            left[i] = right[i] = audioRamp = 0;
            continue;
        }
        audioRamp = fminf(1, fminf(audioRamp + 1.f / 96, (end - at) / 96.f));
        left[i] = stereo[at % AUDIO_FRAMES][0] * audioRamp;
        right[i] = stereo[at % AUDIO_FRAMES][1] * audioRamp;
        ++at;
    }
    atomic_store_explicit(&audioRead, at, memory_order_release);
}

static BOOL openAudio(void) {
    audio = [AVAudioEngine new];
    AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:44100 channels:2];
    AVAudioSourceNodeRenderBlock supply =
        ^OSStatus(BOOL *silent, const AudioTimeStamp *time, AVAudioFrameCount count, AudioBufferList *output) {
          (void)time;
          *silent = NO;
          readAudio(count, output);
          return 0;
        };
    AVAudioSourceNode *source = [[AVAudioSourceNode alloc] initWithFormat:format renderBlock:supply];
    [audio attachNode:source];
#if __MAC_OS_X_VERSION_MIN_REQUIRED >= 270000
    return [audio connect:source to:audio.mainMixerNode format:format error:nil];
#else
    [audio connect:source to:audio.mainMixerNode format:format];
    return YES;
#endif
}

// The engine stops by itself when headphones come or go. Without an output it tries again later.
int64_t engine_host_audio_room(void) {
    if (!audio.isRunning) {
        uint64_t now = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
        if (now < nextAudioTry) return -1;
        nextAudioTry = now + 2 * NSEC_PER_SEC;
        [audio stop];
        audioRead = audioWritten;
        audioRamp = 0;
        @try {
            if (!openAudio() || ![audio startAndReturnError:nil]) return -1;
        } @catch (NSException *exception) {
            // AVAudioSourceNode raises an exception if the system audio component is unavailable.
            audio = nil;
            return -1;
        }
    }
    return AUDIO_FRAMES - (atomic_load_explicit(&audioWritten, memory_order_relaxed) -
                           atomic_load_explicit(&audioRead, memory_order_acquire));
}

void engine_host_write_audio(const float *samples, size_t count) {
    uint64_t at = atomic_load_explicit(&audioWritten, memory_order_relaxed);
    uint64_t read = atomic_load_explicit(&audioRead, memory_order_acquire);
    size_t frames = MIN(count / 2, AUDIO_FRAMES - (at - read));
    size_t start = at % AUDIO_FRAMES, first = MIN(frames, AUDIO_FRAMES - start);
    memcpy(stereo + start, samples, first * sizeof *stereo);
    memcpy(stereo, samples + first * 2, (frames - first) * sizeof *stereo);
    atomic_store_explicit(&audioWritten, at + frames, memory_order_release);
}

void engine_host_toggle_fullscreen(void) { [window toggleFullScreen:nil]; }

void engine_host_stay_awake(uint32_t isWanted) {
    static id<NSObject> kept;
    if ((kept != nil) == (isWanted != 0)) return;
    if (kept) [NSProcessInfo.processInfo endActivity:kept];
    kept = isWanted ? [NSProcessInfo.processInfo beginActivityWithOptions:NSActivityIdleDisplaySleepDisabled
                                                                   reason:@"playing with a controller"]
                    : nil;
}

// Meshes and scenery are shared buffers: their CPU contents survive replacing a
// device.
static BOOL restoreBuffers(NSMutableArray<id<MTLBuffer>> *saved) {
    for (NSUInteger i = 0; i < saved.count; i++) {
        id<MTLBuffer> old = saved[i];
        id<MTLBuffer> copy = [device newBufferWithBytes:old.contents
                                                 length:old.length
                                                options:MTLResourceStorageModeShared];
        if (!copy) return failed(@"cannot restore a mesh or batch", nil);
        saved[i] = copy;
    }
    return YES;
}

static BOOL restoreDevice(void) {
    if (!openMetal()) return NO;
    if (!restoreBuffers(vertexBuffers) || !restoreBuffers(indexBuffers) || !restoreBuffers(batches)) return NO;
    for (NSUInteger i = scenePictures.firstIndex; i != NSNotFound; i = [scenePictures indexGreaterThanIndex:i]) {
        @autoreleasepool {
            if (!uploadPaint(pictures[i - 1], i)) return failed(@"cannot restore a painting", nil);
        }
    }
    return YES;
}

static BOOL repairRenderer(void) {
    if (!atomic_load(&repairs)) return YES;
    // A revoked or unavailable device may take time to return. Keep servicing
    // AppKit between attempts.
    unsigned n = atomic_load(&failures);
    if (n > 1) [NSThread sleepForTimeInterval:MIN(n, 10u) * 0.01];
    if (!drainFrames(250 * NSEC_PER_MSEC)) return NO;
    unsigned work = atomic_exchange(&repairs, 0);
    if (work & (RESET_DEVICE | RESET_QUEUE)) {
        releasePages();
        releaseTargets();
        queue = nil;
        mipmapped = 1;
        if (work & RESET_DEVICE) {
            if (!restoreDevice()) {
                requestRepair(work, frameNumber, lastError);
                return NO;
            }
        } else {
            queue = [device newCommandQueue];
            if (!queue) {
                requestRepair(RESET_DEVICE, frameNumber, @"cannot replace the command queue");
                return NO;
            }
        }
        // Blood sends pages only when they change. Repaint the current one on the
        // new device.
        dispatch_sync(pageQueue, latestPage);
    }
    if (work & (RESET_DEVICE | REFRESH_LAYER)) installLayer();
    return !atomic_load(&repairs);
}

// The first frame using a painting owns its mipmaps, including its completion
// and any retry.
static BOOL encodePaints(id<MTLCommandBuffer> commands) {
    if (mipmapped >= paints.count) return YES;
    id<MTLBlitCommandEncoder> blit = [commands blitCommandEncoder];
    if (!blit) return NO;
    for (NSUInteger i = mipmapped; i < paints.count; i++)
        if (paints[i].mipmapLevelCount > 1) [blit generateMipmapsForTexture:paints[i]];
    [blit endEncoding];
    return YES;
}

static BOOL encodeEffects(id<MTLCommandBuffer> commands, const Frame *frame, id<MTLTexture> screen) {
    if (!encodeScreen(commands, contactPipeline, frame, contactTarget, NO, @[ shapeTarget ])) return NO;
    if (!encodeScreen(commands, brightPipeline, frame, glows[0], NO, @[ sceneColor ])) return NO;
    for (int g = 1; g < GLOWS; g++)
        if (!encodeScreen(commands, shrinkPipeline, frame, glows[g], NO, @[ glows[g - 1] ])) return NO;
    for (int g = GLOWS - 1; g > 0; g--)
        if (!encodeScreen(commands, growPipeline, frame, glows[g - 1], YES, @[ glows[g] ])) return NO;
    NSArray *all = @[ sceneColor, shapeTarget, overlay, contactTarget, glows[0] ];
    return encodeScreen(commands, finishPipeline, frame, screen, NO, all);
}

static id<MTLBuffer> readScreen(id<MTLCommandBuffer> commands, id<MTLTexture> screen) {
    NSUInteger width = screen.width, height = screen.height;
    id<MTLBuffer> pixels = [device newBufferWithLength:width * height * 4 options:MTLResourceStorageModeShared];
    if (!pixels) return nil;
    id<MTLBlitCommandEncoder> blit = [commands blitCommandEncoder];
    if (!blit) return nil;
    [blit copyFromTexture:screen
                     sourceSlice:0
                     sourceLevel:0
                    sourceOrigin:MTLOriginMake(0, 0, 0)
                      sourceSize:MTLSizeMake(width, height, 1)
                        toBuffer:pixels
               destinationOffset:0
          destinationBytesPerRow:width * 4
        destinationBytesPerImage:width * height * 4];
    [blit endEncoding];
    return pixels;
}

// Off-screen tests reach the real completion handler without intentionally
// faulting the GPU.
enum { LOSE_DRAWABLE = 100, LOSE_TARGET, LOSE_COMMAND, LOSE_READBACK, BAD_CLOCK, STALE_DRAWABLE };
void engine_host_fail_next(uint32_t code, uint32_t count) {
    if (!staysBehind) return;
    forcedError = code;
    forcedFrames = count;
}

uint64_t engine_host_draw_attempts(void) { return frameNumber; }

static BOOL completedFrame(id<MTLCommandBuffer> done, uint64_t number, uint64_t submitted, uint32_t fault) {
    NSError *error = done.error;
    MTLCommandBufferStatus status = done.status;
    if (status == MTLCommandBufferStatusCompleted && fault && fault < LOSE_DRAWABLE) {
        status = MTLCommandBufferStatusError;
        error = [NSError errorWithDomain:MTLCommandBufferErrorDomain
                                    code:fault
                                userInfo:@{NSLocalizedDescriptionKey : @"injected test failure"}];
    }
    if (status != MTLCommandBufferStatusCompleted || error) {
        unsigned work = RESET_DEVICE;
        switch (error.code) {
        case MTLCommandBufferErrorInternal:
        case MTLCommandBufferErrorTimeout:
        case MTLCommandBufferErrorNotPermitted:
        case MTLCommandBufferErrorOutOfMemory:
        case MTLCommandBufferErrorMemoryless:
            work = RESET_QUEUE;
            break;
        }
        NSString *reason = [NSString stringWithFormat:@"command status %lu, %@", (unsigned long)status, error];
        requestRepair(work, number, reason);
        return NO;
    }
    double start = done.GPUStartTime, end = fault == BAD_CLOCK ? 0.0 : done.GPUEndTime;
    double duration = (end - start) * 1.0e9;
    uint64_t elapsed = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - submitted;
    BOOL valid = start > 0 && duration > 0 && duration <= elapsed + NSEC_PER_MSEC;
    atomic_store(&gpuNanoseconds, valid ? (uint64_t)duration : 0);
    if (!valid && !atomic_exchange(&reportedBadTime, true)) {
        os_log_error(OS_LOG_DEFAULT, "Metal frame %llu: ignoring invalid GPU times %f to %f", number, start, end);
        fprintf(stderr, "Metal frame %llu: ignoring invalid GPU times %f to %f\n", number, start, end);
    }
    if (!atomic_load(&repairs) && atomic_exchange(&failures, 0)) {
        os_log(OS_LOG_DEFAULT, "Metal frame %llu: drawing resumed", number);
        fprintf(stderr, "Metal frame %llu: drawing resumed\n", number);
    }
    return YES;
}

typedef enum { DRAW_AGAIN, DRAW_OK, SAVE_FAILED } DrawResult;

static DrawResult skipped(unsigned work, NSString *reason) {
    requestRepair(work, frameNumber, reason);
    return DRAW_AGAIN;
}

static DrawResult drawOnce(const Frame *frame, const Instance *instances, size_t instanceCount, const Draw *draws,
                           size_t drawCount, Timing *timing) {
    if (!repairRenderer()) return DRAW_AGAIN;
    uint64_t number = ++frameNumber;
    uint32_t fault = forcedFrames ? forcedError : 0;
    if (forcedFrames) forcedFrames--;
    CGSize size = drawnSize();
    if (fault == LOSE_TARGET || !fitTargets(size) || !preparePaints())
        return skipped(RESET_QUEUE, @"cannot allocate render targets or paint table");

    uint64_t waitStart = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    id<CAMetalDrawable> drawable = staysBehind ? nil : [layer nextDrawable];
    id<MTLTexture> screen = staysBehind ? stage : drawable.texture;
    timing->wait_ns += clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - waitStart;
    if (!screen || fault == LOSE_DRAWABLE) return skipped(REFRESH_LAYER, @"drawable unavailable");
    // The final pass reads the scene at the drawable's pixel coordinates, even during a display change.
    if (fault == STALE_DRAWABLE) size.width += 1;
    if (screen.width != size.width || screen.height != size.height)
        return skipped(REFRESH_LAYER, [NSString stringWithFormat:@"drawable %lux%lu, expected %.0fx%.0f", screen.width,
                                                                 screen.height, size.width, size.height]);

    id<MTLCommandBuffer> commands = fault == LOSE_COMMAND ? nil : [queue commandBuffer];
    id<MTLBuffer> own = instancesForFrame(instances, instanceCount);
    takePage();
    if (!commands || !own || !overlay || !encodePaints(commands) ||
        !encodeShade(commands, frame, own, draws, drawCount) || !encodeScene(commands, frame, own, draws, drawCount) ||
        !encodeEffects(commands, frame, screen))
        return skipped(RESET_QUEUE, @"cannot encode the frame");

    id<MTLBuffer> pixels = nil;
    if (savePath) {
        if (fault != LOSE_READBACK) pixels = readScreen(commands, screen);
        if (!pixels) return skipped(RESET_QUEUE, @"cannot read the frame");
    }

    // The CPU can prepare this frame while the GPU draws the previous one. Only one submission
    // at a time may write the shared depth, colour and shadow targets.
    waitStart = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    long busy = dispatch_semaphore_wait(targetsFree, dispatch_time(DISPATCH_TIME_NOW, 250 * NSEC_PER_MSEC));
    timing->wait_ns += clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - waitStart;
    if (busy) return skipped(RESET_QUEUE, @"GPU is still using the render targets");
    if (atomic_load(&repairs)) {
        dispatch_semaphore_signal(targetsFree);
        return DRAW_AGAIN;
    }

    // presentDrawable: would schedule presentation before the GPU has reported success.
    __block BOOL complete = NO;
    uint64_t submitted = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
    [commands addCompletedHandler:^(id<MTLCommandBuffer> done) {
      complete = completedFrame(done, number, submitted, fault);
      if (complete && drawable) [drawable present];
      dispatch_semaphore_signal(targetsFree);
    }];
    timing->gpu_ns = atomic_exchange(&gpuNanoseconds, 0);
    [commands commit];
    mipmapped = paints.count;
    ringIndex = (ringIndex + 1) % FRAME_COPIES;
    if (!pixels) return DRAW_OK;
    BOOL ready = drainFrames(5 * NSEC_PER_SEC);
    timing->wait_ns += clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - submitted;
    if (!ready) return skipped(RESET_QUEUE, @"capture timed out");
    if (!complete) return DRAW_AGAIN;
    BOOL raw = [savePath.pathExtension isEqualToString:@"bgra"];
    BOOL written = raw ? saveRaw(pixels, screen.width, screen.height, savePath)
                       : savePng(pixels, screen.width, screen.height, savePath);
    return written ? DRAW_OK : SAVE_FAILED;
}

uint32_t engine_host_draw(const Frame *frame, const Instance *instances, size_t instanceCount, const Draw *draws,
                          size_t drawCount, Timing *timing) {
    BOOL visible = !staysBehind && !NSApp.hidden && !window.miniaturized &&
                   (window.occlusionState & NSWindowOcclusionStateVisible);
    if (!mayDraw(staysBehind, visible)) {
        uint64_t start = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
        [NSThread sleepForTimeInterval:1.0 / 30.0];
        timing->wait_ns = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - start;
        timing->gpu_ns = 0;
        return 1;
    }
    // Let the page draw alongside the game until a picture needs its exact words.
    if (savePath) waitForPage();
    // Drop a bad live frame. A film or still needs these exact pixels, so retry
    // before advancing.
    int attempts = savePath ? 3 : 1;
    for (int n = 0; n < attempts; n++) {
        @autoreleasepool {
            DrawResult result = drawOnce(frame, instances, instanceCount, draws, drawCount, timing);
            if (result == DRAW_AGAIN) continue;
            savePath = nil;
            return result == DRAW_OK;
        }
    }
    timing->gpu_ns = 0;
    if (!savePath) return 1;
    savePath = nil;
    return failed(@"Metal could not capture the frame after three attempts", nil);
}

void engine_host_save_next(const uint8_t *path, size_t length) { savePath = text(path, length); }

// Apple's own in-memory controller. It is read through the same code as a real one.
uint32_t engine_host_plug_fake_pad(void) {
    if (!fakePads) fakePads = [NSMutableArray new];
    [fakePads addObject:[GCController controllerWithExtendedGamepad]];
    return (uint32_t)fakePads.count - 1;
}

void engine_host_move_fake_pad(uint32_t slot, float x, float y, uint32_t buttons) {
    GCExtendedGamepad *gamepad = fakePads[slot].extendedGamepad;
    [gamepad.leftThumbstick setValueForXAxis:x yAxis:y];
    NSArray<GCControllerButtonInput *> *order = @[
        gamepad.buttonA, gamepad.buttonB, gamepad.buttonX, gamepad.buttonY, gamepad.rightShoulder, gamepad.buttonMenu,
        gamepad.leftThumbstickButton, gamepad.rightThumbstickButton, gamepad.leftShoulder, gamepad.leftTrigger,
        gamepad.rightTrigger
    ];
    for (NSUInteger bit = 0; bit < order.count; bit++)
        [order[bit] setValue:(buttons >> bit & 1) ? 1.0f : 0.0f];
}

void engine_host_move_fake_joy_con(uint32_t product, uint32_t buttons, uint32_t stick) {
    JoyCon said = {.serial = product, .product = product, .buttons = buttons, .stick = stick};
    os_unfair_lock_lock(&joyConLock);
    // An earlier slot may have opened up since this half joined.
    int slot = -1;
    for (int j = 0; j < JOY_CON_CAPACITY; j++) {
        if (joyCons[j].last.serial == product) {
            slot = j;
            break;
        }
        if (slot < 0 && !joyCons[j].last.serial) slot = j;
    }
    if (slot >= 0) joyCons[slot] = (JoyConSlot){.last = said, .heard = INFINITY};
    os_unfair_lock_unlock(&joyConLock);
}

void engine_host_drop_fake_joy_con(uint32_t product) {
    os_unfair_lock_lock(&joyConLock);
    for (int j = 0; j < JOY_CON_CAPACITY; j++)
        if (joyCons[j].last.serial == product) joyCons[j] = (JoyConSlot){0};
    os_unfair_lock_unlock(&joyConLock);
}

// Queues a genuine key event, handled the same way as a person typing. Needs an open window.
void engine_host_type_key(uint32_t key, uint32_t down, uint32_t command) {
    NSUInteger shift = key == 56 ? NX_DEVICELSHIFTKEYMASK : key == 60 ? NX_DEVICERSHIFTKEYMASK : 0;
    NSEvent *event =
        [NSEvent keyEventWithType:shift  ? NSEventTypeFlagsChanged
                                  : down ? NSEventTypeKeyDown
                                         : NSEventTypeKeyUp
                               location:NSZeroPoint
                          modifierFlags:(down ? shift : 0) | (command ? NSEventModifierFlagCommand : 0)timestamp:0
                           windowNumber:0
                                context:nil
                             characters:@""
            charactersIgnoringModifiers:@""
                              isARepeat:NO
                                keyCode:(unsigned short)key];
    [NSApp postEvent:event atStart:NO];
}

// AppKit gives no clicks to a window nobody sees, so pretended events go straight to its view.
static NSEvent *mouseEvent(NSEventType type, float across, float down) {
    NSView *view = window.contentView;
    NSPoint point = NSMakePoint(across * view.bounds.size.width, (1 - down) * view.bounds.size.height);
    return [NSEvent mouseEventWithType:type
                              location:[view convertPoint:point toView:nil]
                         modifierFlags:0
                             timestamp:0
                          windowNumber:window.windowNumber
                               context:nil
                           eventNumber:0
                            clickCount:1
                              pressure:0];
}

void engine_host_move_mouse(float across, float down) {
    if (mouseIsDown)
        [window.contentView mouseDragged:mouseEvent(NSEventTypeLeftMouseDragged, across, down)];
    else
        [window.contentView mouseMoved:mouseEvent(NSEventTypeMouseMoved, across, down)];
}

void engine_host_press_mouse(float across, float down, uint32_t isDown) {
    if (isDown)
        [window.contentView mouseDown:mouseEvent(NSEventTypeLeftMouseDown, across, down)];
    else
        [window.contentView mouseUp:mouseEvent(NSEventTypeLeftMouseUp, across, down)];
}

// Here AppKit decides, as it does for a hand, whether the click that brings the window forward also reaches
// the picture. It only asks about windows on show, so this one is for a moment, out of sight and transparent.
void engine_host_click_unfocused(float across, float down) {
    @autoreleasepool {
        window.alphaValue = 0;
        [window setFrameOrigin:NSMakePoint(-20000, -20000)];
        [window orderBack:nil];
        [NSApp sendEvent:mouseEvent(NSEventTypeLeftMouseDown, across, down)];
        [NSApp sendEvent:mouseEvent(NSEventTypeLeftMouseUp, across, down)];
        [window orderOut:nil];
        window.alphaValue = 1;
    }
}

void engine_host_turn_wheel(float notches) {
    CGEventRef event =
        CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitPixel, 1, (int32_t)(-notches * POINTS_PER_NOTCH));
    [window.contentView scrollWheel:[NSEvent eventWithCGEvent:event]];
    CFRelease(event);
}
