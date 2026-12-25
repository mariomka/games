// The macOS side of `engine.Host`: one window, one Metal queue, the keyboard and controllers.
// It decides nothing. Shaders, meshes, cameras and rules all arrive from Blood.
#import <AppKit/AppKit.h>
#import <GameController/GameController.h>
#import <ImageIO/ImageIO.h>
#import <Metal/Metal.h>
#import <QuartzCore/CAMetalLayer.h>
#import <UniformTypeIdentifiers/UniformTypeIdentifiers.h>
#include <stdatomic.h>
#include <time.h>

#include "types.h"

enum { FRAMES_IN_FLIGHT = 3, SAMPLES = 4, KEY_COUNT = 128, PAD_CAPACITY = 4, PAD_JUMP = 1 };

static NSWindow *window;
static CAMetalLayer *layer;
static id<MTLDevice> device;
static id<MTLCommandQueue> queue;
static id<MTLRenderPipelineState> celPipeline, outlinePipeline;
static id<MTLDepthStencilState> depthState;
static id<MTLTexture> colorTarget, depthTarget;
static NSMutableArray<id<MTLBuffer>> *vertexBuffers, *indexBuffers;
static id<MTLBuffer> instanceRing[FRAMES_IN_FLIGHT];
static NSUInteger ringIndex;
static dispatch_semaphore_t freeFrames;
static _Atomic uint64_t gpuNanoseconds;
static NSMutableArray<GCController *> *fakePads;
static NSString *savePath;
static NSString *lastError = @"";
static uint64_t keysDown[2];
static BOOL closeRequested;

static uint32_t failed(NSString *what, NSError *error) {
    lastError = error ? [NSString stringWithFormat:@"%@: %@", what, error.localizedDescription] : what;
    return 0;
}

static NSString *text(const uint8_t *bytes, size_t length) {
    return [[NSString alloc] initWithBytes:bytes length:length encoding:NSUTF8StringEncoding];
}

uint64_t engine_host_error(uint8_t *out, size_t capacity) {
    NSData *utf8 = [lastError dataUsingEncoding:NSUTF8StringEncoding];
    NSUInteger length = MIN(utf8.length, capacity);
    [utf8 getBytes:out length:length];
    return length;
}

@interface WindowEvents : NSObject <NSWindowDelegate>
@end

@implementation WindowEvents
- (BOOL)windowShouldClose:(NSWindow *)sender {
    (void)sender;
    closeRequested = YES;
    return NO;
}
// Key-up events go to whichever app has focus, so held keys would stick.
- (void)windowDidResignKey:(NSNotification *)note {
    (void)note;
    keysDown[0] = keysDown[1] = 0;
}
@end

static WindowEvents *windowEvents;

static id<MTLRenderPipelineState> makePipeline(id<MTLLibrary> library, NSString *name, NSError **error) {
    MTLRenderPipelineDescriptor *wanted = [MTLRenderPipelineDescriptor new];
    wanted.vertexFunction = [library newFunctionWithName:[name stringByAppendingString:@"_vertex"]];
    wanted.fragmentFunction = [library newFunctionWithName:[name stringByAppendingString:@"_fragment"]];
    wanted.colorAttachments[0].pixelFormat = MTLPixelFormatBGRA8Unorm;
    wanted.depthAttachmentPixelFormat = MTLPixelFormatDepth32Float;
    wanted.rasterSampleCount = SAMPLES;
    return [device newRenderPipelineStateWithDescriptor:wanted error:error];
}

static void openWindow(NSString *title, uint32_t width, uint32_t height) {
    [NSApplication sharedApplication];
    [NSApp setActivationPolicy:NSApplicationActivationPolicyRegular];
    NSWindowStyleMask style = NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable;
    window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0, 0, width, height)
                                         styleMask:style
                                           backing:NSBackingStoreBuffered
                                             defer:NO];
    windowEvents = [WindowEvents new];
    window.releasedWhenClosed = NO;
    window.delegate = windowEvents;
    window.title = title;
    layer = [CAMetalLayer layer];
    layer.device = device;
    layer.pixelFormat = MTLPixelFormatBGRA8Unorm;
    layer.framebufferOnly = NO;
    layer.maximumDrawableCount = FRAMES_IN_FLIGHT;
    window.contentView.layer = layer;
    window.contentView.wantsLayer = YES;
    [window center];
    [window makeKeyAndOrderFront:nil];
    [NSApp finishLaunching];
    [NSApp activate];
}

uint32_t engine_host_open(const uint8_t *title, size_t titleLength, const uint8_t *shader, size_t shaderLength,
                          uint32_t width, uint32_t height) {
    @autoreleasepool {
        device = MTLCreateSystemDefaultDevice();
        if (!device) return failed(@"no Metal device", nil);
        NSError *error = nil;
        id<MTLLibrary> library = [device newLibraryWithSource:text(shader, shaderLength) options:nil error:&error];
        if (!library) return failed(@"shader does not compile", error);
        celPipeline = makePipeline(library, @"cel", &error);
        if (!celPipeline) return failed(@"cel pipeline", error);
        outlinePipeline = makePipeline(library, @"outline", &error);
        if (!outlinePipeline) return failed(@"outline pipeline", error);
        MTLDepthStencilDescriptor *depth = [MTLDepthStencilDescriptor new];
        depth.depthCompareFunction = MTLCompareFunctionLess;
        depth.depthWriteEnabled = YES;
        depthState = [device newDepthStencilStateWithDescriptor:depth];
        queue = [device newCommandQueue];
        freeFrames = dispatch_semaphore_create(FRAMES_IN_FLIGHT);
        vertexBuffers = [NSMutableArray new];
        indexBuffers = [NSMutableArray new];
        openWindow(text(title, titleLength), width, height);
        return 1;
    }
}

// Mesh ids start at 1, so 0 can mean failure.
uint32_t engine_host_upload(const Vertex *vertices, size_t vertexCount, const uint32_t *indices, size_t indexCount) {
    id<MTLBuffer> v = [device newBufferWithBytes:vertices length:vertexCount * sizeof *vertices options:0];
    id<MTLBuffer> i = [device newBufferWithBytes:indices length:indexCount * sizeof *indices options:0];
    if (!v || !i) return failed(@"no memory for mesh", nil);
    [vertexBuffers addObject:v];
    [indexBuffers addObject:i];
    return (uint32_t)vertexBuffers.count;
}

static void handleKey(NSEvent *event) {
    if (event.keyCode >= KEY_COUNT) return;
    uint64_t bit = 1ull << (event.keyCode % 64);
    BOOL isCommand = (event.modifierFlags & NSEventModifierFlagCommand) != 0;
    if (event.type == NSEventTypeKeyUp) {
        keysDown[event.keyCode / 64] &= ~bit;
    } else if (!isCommand) {
        keysDown[event.keyCode / 64] |= bit;
    } else if ([event.charactersIgnoringModifiers isEqualToString:@"q"]) {
        closeRequested = YES;
    }
}

static Pad readPad(GCController *controller) {
    GCExtendedGamepad *gamepad = controller.extendedGamepad;
    float x = gamepad.leftThumbstick.xAxis.value + gamepad.dpad.xAxis.value;
    float y = gamepad.leftThumbstick.yAxis.value + gamepad.dpad.yAxis.value;
    return (Pad){
        .id = (uint64_t)(uintptr_t)controller,
        .stick_x = MAX(-1.0f, MIN(1.0f, x)),
        .stick_y = MAX(-1.0f, MIN(1.0f, y)),
        .buttons = gamepad.buttonA.isPressed ? PAD_JUMP : 0,
    };
}

void engine_host_poll(Snapshot *out) {
    @autoreleasepool {
        NSEvent *event;
        while ((event = [NSApp nextEventMatchingMask:NSEventMaskAny
                                           untilDate:nil
                                              inMode:NSDefaultRunLoopMode
                                             dequeue:YES])) {
            BOOL isKey = event.type == NSEventTypeKeyDown || event.type == NSEventTypeKeyUp;
            // Forwarding plain keys would make AppKit beep, since no view accepts them.
            if (isKey)
                handleKey(event);
            else
                [NSApp sendEvent:event];
        }
        *out = (Snapshot){.keys = {keysDown[0], keysDown[1]}, .close_requested = closeRequested};
        for (GCController *controller in [(fakePads ?: @[]) arrayByAddingObjectsFromArray:GCController.controllers]) {
            if (out->pad_count == PAD_CAPACITY) break;
            if (controller.extendedGamepad) out->pads[out->pad_count++] = readPad(controller);
        }
        CGSize size = [window.contentView convertSizeToBacking:window.contentView.bounds.size];
        out->width = MAX(1, (uint32_t)size.width);
        out->height = MAX(1, (uint32_t)size.height);
    }
}

static id<MTLTexture> makeTarget(MTLPixelFormat format, NSUInteger width, NSUInteger height) {
    MTLTextureDescriptor *wanted = [MTLTextureDescriptor texture2DDescriptorWithPixelFormat:format
                                                                                      width:width
                                                                                     height:height
                                                                                  mipmapped:NO];
    wanted.textureType = MTLTextureType2DMultisample;
    wanted.sampleCount = SAMPLES;
    wanted.usage = MTLTextureUsageRenderTarget;
    wanted.storageMode = MTLStorageModeMemoryless;
    return [device newTextureWithDescriptor:wanted];
}

static void fitTargets(NSUInteger width, NSUInteger height) {
    layer.contentsScale = window.backingScaleFactor;
    layer.drawableSize = CGSizeMake(width, height);
    if (colorTarget.width == width && colorTarget.height == height) return;
    colorTarget = makeTarget(MTLPixelFormatBGRA8Unorm, width, height);
    depthTarget = makeTarget(MTLPixelFormatDepth32Float, width, height);
}

static id<MTLBuffer> instancesForFrame(const Instance *instances, size_t count) {
    NSUInteger length = MAX(count, 1) * sizeof *instances;
    ringIndex = (ringIndex + 1) % FRAMES_IN_FLIGHT;
    if (instanceRing[ringIndex].length < length) {
        instanceRing[ringIndex] = [device newBufferWithLength:length * 2 options:0];
    }
    memcpy(instanceRing[ringIndex].contents, instances, count * sizeof *instances);
    return instanceRing[ringIndex];
}

static void encodeDraws(id<MTLRenderCommandEncoder> encoder, id<MTLBuffer> instances, const Draw *draws, size_t count) {
    for (size_t d = 0; d < count; d++) {
        id<MTLBuffer> indices = indexBuffers[draws[d].mesh - 1];
        [encoder setVertexBuffer:vertexBuffers[draws[d].mesh - 1] offset:0 atIndex:0];
        [encoder setVertexBuffer:instances offset:draws[d].first * sizeof(Instance) atIndex:1];
        [encoder drawIndexedPrimitives:MTLPrimitiveTypeTriangle
                            indexCount:indices.length / sizeof(uint32_t)
                             indexType:MTLIndexTypeUInt32
                           indexBuffer:indices
                     indexBufferOffset:0
                         instanceCount:draws[d].count];
    }
}

static uint32_t writePng(id<MTLBuffer> pixels, NSUInteger width, NSUInteger height, NSString *path) {
    CGColorSpaceRef space = CGColorSpaceCreateWithName(kCGColorSpaceSRGB);
    CGBitmapInfo layout = kCGBitmapByteOrder32Little | (CGBitmapInfo)kCGImageAlphaNoneSkipFirst;
    CGContextRef context = CGBitmapContextCreate(pixels.contents, width, height, 8, width * 4, space, layout);
    CGImageRef image = CGBitmapContextCreateImage(context);
    CFURLRef url = (__bridge CFURLRef)[NSURL fileURLWithPath:path];
    CGImageDestinationRef file =
        CGImageDestinationCreateWithURL(url, (__bridge CFStringRef)UTTypePNG.identifier, 1, NULL);
    if (file) CGImageDestinationAddImage(file, image, NULL);
    BOOL written = file && CGImageDestinationFinalize(file);
    if (file) CFRelease(file);
    CGImageRelease(image);
    CGContextRelease(context);
    CGColorSpaceRelease(space);
    return written ? 1 : failed([@"cannot write " stringByAppendingString:path], nil);
}

uint32_t engine_host_draw(const Frame *frame, const Instance *instances, size_t instanceCount, const Draw *draws,
                          size_t drawCount, Timing *timing) {
    @autoreleasepool {
        CGSize size = [window.contentView convertSizeToBacking:window.contentView.bounds.size];
        NSUInteger width = MAX(1, (NSUInteger)size.width), height = MAX(1, (NSUInteger)size.height);
        fitTargets(width, height);

        uint64_t waitStart = clock_gettime_nsec_np(CLOCK_UPTIME_RAW);
        dispatch_semaphore_wait(freeFrames, DISPATCH_TIME_FOREVER);
        id<CAMetalDrawable> drawable = [layer nextDrawable];
        timing->wait_ns = clock_gettime_nsec_np(CLOCK_UPTIME_RAW) - waitStart;
        timing->gpu_ns = atomic_load(&gpuNanoseconds);
        if (!drawable) {
            dispatch_semaphore_signal(freeFrames);
            return 1;
        }

        MTLRenderPassDescriptor *pass = [MTLRenderPassDescriptor renderPassDescriptor];
        pass.colorAttachments[0].texture = colorTarget;
        pass.colorAttachments[0].resolveTexture = drawable.texture;
        pass.colorAttachments[0].loadAction = MTLLoadActionClear;
        pass.colorAttachments[0].storeAction = MTLStoreActionMultisampleResolve;
        pass.colorAttachments[0].clearColor =
            MTLClearColorMake(frame->background[0], frame->background[1], frame->background[2], 1);
        pass.depthAttachment.texture = depthTarget;
        pass.depthAttachment.loadAction = MTLLoadActionClear;
        pass.depthAttachment.storeAction = MTLStoreActionDontCare;
        pass.depthAttachment.clearDepth = 1;

        id<MTLCommandBuffer> commands = [queue commandBuffer];
        id<MTLRenderCommandEncoder> encoder = [commands renderCommandEncoderWithDescriptor:pass];
        id<MTLBuffer> placed = instancesForFrame(instances, instanceCount);
        [encoder setDepthStencilState:depthState];
        [encoder setFrontFacingWinding:MTLWindingCounterClockwise];
        [encoder setVertexBytes:frame length:sizeof *frame atIndex:2];
        [encoder setFragmentBytes:frame length:sizeof *frame atIndex:2];
        [encoder setRenderPipelineState:celPipeline];
        [encoder setCullMode:MTLCullModeBack];
        encodeDraws(encoder, placed, draws, drawCount);
        [encoder setRenderPipelineState:outlinePipeline];
        [encoder setCullMode:MTLCullModeFront];
        encodeDraws(encoder, placed, draws, drawCount);
        [encoder endEncoding];

        id<MTLBuffer> pixels = nil;
        if (savePath) {
            pixels = [device newBufferWithLength:width * height * 4 options:MTLResourceStorageModeShared];
            id<MTLBlitCommandEncoder> blit = [commands blitCommandEncoder];
            [blit copyFromTexture:drawable.texture
                             sourceSlice:0
                             sourceLevel:0
                            sourceOrigin:MTLOriginMake(0, 0, 0)
                              sourceSize:MTLSizeMake(width, height, 1)
                                toBuffer:pixels
                       destinationOffset:0
                  destinationBytesPerRow:width * 4
                destinationBytesPerImage:width * height * 4];
            [blit endEncoding];
        }

        [commands presentDrawable:drawable];
        [commands addCompletedHandler:^(id<MTLCommandBuffer> done) {
          atomic_store(&gpuNanoseconds, (uint64_t)((done.GPUEndTime - done.GPUStartTime) * 1e9));
          dispatch_semaphore_signal(freeFrames);
        }];
        [commands commit];

        if (!pixels) return 1;
        [commands waitUntilCompleted];
        NSString *path = savePath;
        savePath = nil;
        return writePng(pixels, width, height, path);
    }
}

void engine_host_save_next(const uint8_t *path, size_t length) { savePath = text(path, length); }

// Apple's own in-memory controller. It is read through the same code as a real one.
uint32_t engine_host_plug_fake_pad(void) {
    if (!fakePads) fakePads = [NSMutableArray new];
    [fakePads addObject:[GCController controllerWithExtendedGamepad]];
    return (uint32_t)fakePads.count - 1;
}

void engine_host_move_fake_pad(uint32_t slot, float x, float y, uint32_t jump) {
    GCExtendedGamepad *gamepad = fakePads[slot].extendedGamepad;
    [gamepad.leftThumbstick setValueForXAxis:x yAxis:y];
    [gamepad.buttonA setValue:jump ? 1.0f : 0.0f];
}

// Queues a genuine key event, handled the same way as a person typing. Needs an open window.
void engine_host_type_key(uint32_t key, uint32_t down) {
    NSEvent *event = [NSEvent keyEventWithType:down ? NSEventTypeKeyDown : NSEventTypeKeyUp
                                      location:NSZeroPoint
                                 modifierFlags:0
                                     timestamp:0
                                  windowNumber:0
                                       context:nil
                                    characters:@""
                   charactersIgnoringModifiers:@""
                                     isARepeat:NO
                                       keyCode:(unsigned short)key];
    [NSApp postEvent:event atStart:NO];
}
