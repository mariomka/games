// Real Core Haptics patterns, fake controllers and players. No input, window or hardware output.
#import <AppKit/AppKit.h>
#import <CoreHaptics/CoreHaptics.h>
#import <GameController/GameController.h>
#import <QuartzCore/QuartzCore.h>
#include <assert.h>

static void waitFor(dispatch_semaphore_t event) {
    long result = dispatch_semaphore_wait(event, dispatch_time(DISPATCH_TIME_NOW, 3 * NSEC_PER_SEC));
    assert(result == 0);
}

@interface FakeMotor : NSObject
@property BOOL playsHapticsOnly, autoShutdownEnabled;
@property int starts;
@property(strong) dispatch_semaphore_t started, stopped, starting, resume;
@end

@implementation FakeMotor
- (instancetype)init {
    if ((self = [super init])) {
        _started = dispatch_semaphore_create(0);
        _stopped = dispatch_semaphore_create(0);
        _starting = dispatch_semaphore_create(0);
    }
    return self;
}
- (BOOL)startAndReturnError:(NSError **)error {
    (void)error;
    assert(self.playsHapticsOnly && self.autoShutdownEnabled);
    dispatch_semaphore_signal(self.starting);
    if (self.resume) waitFor(self.resume);
    return YES;
}
- (id)createPlayerWithPattern:(CHHapticPattern *)pattern error:(NSError **)error {
    (void)error;
    assert(fabs(pattern.duration - 0.057) < 0.0001);
    return self;
}
- (BOOL)startAtTime:(NSTimeInterval)time error:(NSError **)error {
    (void)error;
    assert(time == CHHapticTimeImmediate);
    self.starts++;
    dispatch_semaphore_signal(self.started);
    return YES;
}
- (BOOL)stopAtTime:(NSTimeInterval)time error:(NSError **)error {
    (void)error;
    assert(time == CHHapticTimeImmediate);
    return YES;
}
- (void)stopWithCompletionHandler:(id)handler {
    (void)handler;
    dispatch_semaphore_signal(self.stopped);
}
@end

@interface FakeHaptics : NSObject
@property(copy) NSDictionary<NSString *, FakeMotor *> *outputs;
@end
@implementation FakeHaptics
- (NSSet *)supportedLocalities {
    return [NSSet setWithArray:self.outputs.allKeys];
}
- (id)createEngineWithLocality:(GCHapticsLocality)locality {
    assert(self.outputs[locality]);
    return self.outputs[locality];
}
@end

static NSArray *attached;
@interface FakePad : NSObject
@property(copy) NSString *productCategory, *vendorName;
@property(strong) NSObject *extendedGamepad;
@property(strong) GCDeviceHaptics *haptics;
+ (NSArray *)controllers;
@end
@implementation FakePad
+ (NSArray *)controllers {
    return attached;
}
@end

@interface Focus : NSObject
@property BOOL isActive;
@property(strong) NSObject *keyWindow;
@end
@implementation Focus
@end

static Focus *app;
#define NSApp app
#define GCController FakePad
#import "haptics.m"
#undef GCController
#undef NSApp

static const Pulse pull[] = {{0, 22, .22, .15}, {22, 35, .50, .06}};
static const uint64_t left = 81, right = 37;

int main(void) {
    @autoreleasepool {
        app = [Focus new];
        FakePad *usb = [FakePad new], *pair = [FakePad new];
        usb.productCategory = @"HID";
        usb.vendorName = @"USB Joystick   ";
        usb.extendedGamepad = [NSObject new];
        pair.productCategory = @"Nintendo Switch Joy-Con (L/R)";
        pair.vendorName = @"Joy-Con (L/R)";
        FakeMotor *first = [FakeMotor new], *second = [FakeMotor new], *shared = [FakeMotor new];
        FakeHaptics *haptics = [FakeHaptics new];
        pair.haptics = (id)haptics;
        haptics.outputs = @{GCHapticsLocalityDefault : shared, @"JoyCon (L)" : first, @"JoyCon (R)" : second};

        // HID sees the halves before GameController delivers the pair. The poll order differs from both.
        uint64_t plain = (uint64_t)(uintptr_t)usb;
        Snapshot s = {.pad_count = 3,
                      .pads = {{.id = right}, {.id = plain}, {.id = left}},
                      .joy_con_count = 2,
                      .joy_cons = {{.product = 0x2006}, {.product = 0x2007}}};
        attached = @[ usb ];
        matchControllerHaptics(&s, left, right, true, false);
        assert(!motors.count && !s.pads[1].can_vibrate);
        attached = @[ pair, usb ];
        matchControllerHaptics(&s, left, right, false, true);
        assert(!motors.count && !s.pads[0].can_vibrate && !s.pads[2].can_vibrate);
        matchControllerHaptics(&s, left, right, true, true);
        assert(motors.count == 2 && s.pads[0].can_vibrate && s.pads[2].can_vibrate && !s.pads[1].can_vibrate);
        engine_host_vibrate(left, pull, 2);
        app.isActive = YES;
        engine_host_vibrate(right, pull, 2);
        assert(!motors[@(left)].ticket && !motors[@(right)].ticket);
        app.keyWindow = [NSObject new];
        engine_host_vibrate(plain, pull, 2);
        engine_host_vibrate((uint64_t)(uintptr_t)pair, pull, 2);
        engine_host_vibrate(left, pull, 2);
        waitFor(first.started);
        assert(first.starts == 1 && second.starts == 0 && shared.starts == 0);
        engine_host_vibrate(right, pull, 2);
        waitFor(second.started);
        assert(first.starts == 1 && second.starts == 1 && shared.starts == 0);
        puts("Late pair, inactive app, missing key window and independent sideways motors passed.");

        s.joy_con_count = 1;
        matchControllerHaptics(&s, left, 0, true, false);
        waitFor(second.stopped);
        assert(motors.count == 1 && !s.pads[0].can_vibrate && s.pads[2].can_vibrate);
        keepControllerHaptics(NULL);
        waitFor(first.stopped);
        assert(!motors.count);
        puts("Losing one half only stops that side. Losing focus stops both.");

        s.joy_con_count = 2;
        haptics.outputs = @{GCHapticsLocalityDefault : shared, GCHapticsLocalityAll : shared};
        matchControllerHaptics(&s, left, right, true, false);
        assert(!motors.count);
        pair.haptics = nil;
        matchControllerHaptics(&s, left, right, true, false);
        assert(!motors.count);
        pair.haptics = (id)haptics;
        pair.productCategory = @"Nintendo Switch Joy-Con (L)";
        matchControllerHaptics(&s, left, right, true, false);
        assert(motors.count == 1 && motors[@(left)].controller == pair && !pair.extendedGamepad);
        s.joy_cons[1].product = 0x2006;
        matchControllerHaptics(&s, left, 0, true, false);
        assert(!motors.count);
        s.joy_con_count = 1;
        attached = @[ pair, pair ];
        matchControllerHaptics(&s, left, 0, true, false);
        assert(!motors.count && !shared.starts);
        puts("Shared-only and ambiguous motors stay quiet. A single HID half needs no extended profile.");

        // Disconnect while the controller engine is starting, before the queued strike can run.
        attached = @[ pair ];
        shared.resume = dispatch_semaphore_create(0);
        matchControllerHaptics(&s, left, 0, true, false);
        engine_host_vibrate(left, pull, 2);
        waitFor(shared.starting);
        attached = @[];
        matchControllerHaptics(&s, left, 0, true, false);
        dispatch_semaphore_signal(shared.resume);
        waitFor(shared.stopped);
        assert(!motors.count && !shared.starts);

        usb.haptics = (id)haptics;
        attached = @[ usb ];
        shared.resume = nil;
        matchControllerHaptics(&s, left, 0, true, false);
        assert(motors.count == 1 && s.pads[1].can_vibrate);
        engine_host_vibrate(plain, pull, 2);
        waitFor(shared.started);
        engine_host_vibrate(plain, NULL, 0);
        waitFor(shared.stopped);
        assert(!motors.count && shared.starts == 1);
        puts("Disconnect during startup, ordinary default motor and explicit stop passed.");
    }
}
