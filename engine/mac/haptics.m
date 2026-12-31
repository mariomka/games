// Only a connected controller can supply an engine. Never fall back to the computer's own hardware.
#import <AppKit/AppKit.h>
#import <CoreHaptics/CoreHaptics.h>
#import <GameController/GameController.h>
#import <QuartzCore/QuartzCore.h>

#include "haptics.h"

@interface PadMotor : NSObject {
    dispatch_queue_t _queue;
    CHHapticEngine *_engine;
    id<CHHapticPatternPlayer> _player;
}
@property(atomic, strong) NSObject *ticket;
@property(nonatomic, strong) GCController *controller;
@property(nonatomic, copy) GCHapticsLocality locality;
@property(nonatomic, copy) NSString *diagnosticName;
- (void)play:(CHHapticPattern *)pattern on:(GCDeviceHaptics *)haptics;
- (void)stop;
@end

@implementation PadMotor
- (instancetype)init {
    if ((self = [super init])) _queue = dispatch_queue_create("engine.pad", DISPATCH_QUEUE_SERIAL);
    return self;
}

// Starting a sleeping engine can block. An unplug or pause during startup invalidates the ticket immediately.
- (void)play:(CHHapticPattern *)pattern on:(GCDeviceHaptics *)haptics {
    NSObject *ticket = self.ticket = [NSObject new];
    CFTimeInterval requested = CACurrentMediaTime();
    NSString *name = self.diagnosticName;
    dispatch_async(_queue, ^{
      if (self.ticket != ticket) return;
      if (!self->_engine) {
          self->_engine = [haptics createEngineWithLocality:self.locality];
          self->_engine.playsHapticsOnly = YES;
          self->_engine.autoShutdownEnabled = YES;
      }
      NSError *error = nil;
      if (![self->_engine startAndReturnError:&error]) {
          if (name)
              fprintf(stderr, "%s | Core Haptics could not start the engine (%ld).\n", name.UTF8String,
                      (long)error.code);
          self->_engine = nil;
          return;
      }
      [self->_player stopAtTime:CHHapticTimeImmediate error:nil];
      self->_player = [self->_engine createPlayerWithPattern:pattern error:&error];
      if (self.ticket != ticket) return;
      if (CACurrentMediaTime() - requested > 0.1) {
          if (name) fprintf(stderr, "%s | Core Haptics started too late. Skipped this effect.\n", name.UTF8String);
          return;
      }
      if (![self->_player startAtTime:CHHapticTimeImmediate error:&error]) {
          if (name)
              fprintf(stderr, "%s | Core Haptics could not start the effect (%ld).\n", name.UTF8String,
                      (long)error.code);
          self->_player = nil;
          self->_engine = nil;
      }
    });
}

- (void)stop {
    self.ticket = nil;
    dispatch_async(_queue, ^{
      [self->_player stopAtTime:CHHapticTimeImmediate error:nil];
      [self->_engine stopWithCompletionHandler:nil];
      self->_player = nil;
      self->_engine = nil;
    });
}
@end

// The window thread owns the table. The number in a snapshot is an identity, never a pointer to dereference.
static NSMutableDictionary<NSNumber *, PadMotor *> *motors;

static void stopPad(NSNumber *key) {
    [motors[key] stop];
    [motors removeObjectForKey:key];
}

void keepControllerHaptics(const Snapshot *snapshot) {
    if (!motors.count) return;
    for (NSNumber *key in motors.allKeys) {
        BOOL connected = NO;
        for (uint32_t i = 0; snapshot && i < snapshot->pad_count; i++) {
            Pad pad = snapshot->pads[i];
            if (pad.id == key.unsignedLongLongValue && pad.can_vibrate) connected = YES;
        }
        if (!connected) stopPad(key);
    }
}

static Pad *findPad(Snapshot *snapshot, uint64_t padID) {
    if (!padID) return NULL;
    for (uint32_t i = 0; i < snapshot->pad_count; i++)
        if (snapshot->pads[i].id == padID) return &snapshot->pads[i];
    return NULL;
}

static void matchPad(Pad *pad, GCController *controller, GCHapticsLocality locality, bool ready,
                     NSMutableArray<NSString *> *lines, NSString *name, NSString *reason) {
    if (lines) {
        NSString *answer = reason ? [NSString stringWithFormat:@"no (%@)", reason]
                                  : [NSString stringWithFormat:@"yes (Core Haptics, %@)", locality];
        [lines addObject:[NSString stringWithFormat:@"%@ | vibration %@", name, answer]];
    }
    if (!pad || !ready || reason || !controller || !locality) return;
    pad->can_vibrate = 1;
    NSNumber *key = @(pad->id);
    PadMotor *motor = motors[key];
    if (motor.controller != controller || ![motor.locality isEqual:locality]) {
        [motor stop];
        motor = [PadMotor new];
        motor.controller = controller;
        motor.locality = locality;
        if (!motors) motors = [NSMutableDictionary new];
        motors[key] = motor;
    }
    if (lines) motor.diagnosticName = name;
}

// A joined controller has no game seat. Its advertised per-side actuators belong to the HID seats.
// Never use Default or All on a pair, and never guess between two controllers on the same side.
static void matchJoyCon(Snapshot *snapshot, uint64_t padID, BOOL left, NSArray<GCController *> *controllers, bool ready,
                        NSMutableArray<NSString *> *lines) {
    uint32_t product = left ? 0x2006 : 0x2007;
    int inputs = 0;
    for (uint32_t i = 0; i < snapshot->joy_con_count; i++) {
        if (snapshot->joy_cons[i].product == product) inputs++;
    }
    if (!inputs && !lines) return;
    GCController *source = nil;
    int candidates = 0;
    for (GCController *controller in controllers) {
        NSString *category = controller.productCategory;
        if (![category hasPrefix:@"Nintendo Switch Joy-Con"]) continue;
        if ([category hasSuffix:left ? @"(R)" : @"(L)"]) continue;
        candidates++;
        source = controller;
    }
    if (!inputs && !candidates) return;
    NSString *name = left ? @"Joy-Con (L)" : @"Joy-Con (R)";
    NSString *reason = nil;
    Pad *pad = findPad(snapshot, padID);
    GCHapticsLocality locality = nil;
    if (!inputs)
        reason = @"waiting for the HID input";
    else if (!candidates)
        reason = @"waiting for GameController";
    else if (inputs != 1 || candidates != 1)
        reason = @"multiple controllers on the same side";
    else if (!pad)
        reason = @"no free input slot";
    else if (!source.haptics)
        reason = @"GameController reports no haptics";
    else {
        NSSet<GCHapticsLocality> *locations = source.haptics.supportedLocalities;
        locality = [locations member:left ? @"JoyCon (L)" : @"JoyCon (R)"];
        if (!locality) locality = [locations member:left ? GCHapticsLocalityLeftHandle : GCHapticsLocalityRightHandle];
        if (!locality && [source.productCategory hasSuffix:left ? @"(L)" : @"(R)"])
            locality = [locations member:GCHapticsLocalityDefault];
        if (!locality) reason = @"no independent motor for this side";
    }
    matchPad(pad, source, locality, ready, lines, name, reason);
}

void matchControllerHaptics(Snapshot *snapshot, uint64_t left, uint64_t right, bool ready, bool report) {
    for (uint32_t i = 0; i < snapshot->pad_count; i++)
        snapshot->pads[i].can_vibrate = 0;
    if (!ready && !report) return keepControllerHaptics(NULL);
    NSArray<GCController *> *controllers = GCController.controllers;
    NSMutableArray<NSString *> *lines = report ? [NSMutableArray new] : nil;
    for (GCController *controller in controllers) {
        if ([controller.productCategory hasPrefix:@"Nintendo Switch Joy-Con"]) continue;
        Pad *pad = findPad(snapshot, (uint64_t)(uintptr_t)controller);
        NSString *reason = nil;
        if (!controller.extendedGamepad)
            reason = @"no extended gamepad input profile";
        else if (!pad)
            reason = @"no free input slot";
        else if (!controller.haptics)
            reason = @"GameController reports no haptics";
        NSString *name = report ? [controller.vendorName
                                      stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet]
                                : nil;
        matchPad(pad, controller, GCHapticsLocalityDefault, ready, lines, name ?: controller.productCategory, reason);
    }
    matchJoyCon(snapshot, left, YES, controllers, ready, lines);
    matchJoyCon(snapshot, right, NO, controllers, ready, lines);
    keepControllerHaptics(snapshot);
    if (lines) {
        static NSArray<NSString *> *previous;
        if (!lines.count) [lines addObject:@"No controllers detected."];
        NSMutableArray<NSString *> *known = [previous mutableCopy] ?: [NSMutableArray new];
        for (NSString *line in lines) {
            NSUInteger index = [known indexOfObject:line];
            if (index == NSNotFound)
                fprintf(stderr, "%s\n", line.UTF8String);
            else
                [known removeObjectAtIndex:index];
        }
        previous = lines;
    }
}

void engine_host_vibrate(uint64_t padID, const Pulse *pulses, size_t count) {
    @autoreleasepool {
        NSNumber *key = @(padID);
        if (!count) return stopPad(key);
        if (!NSApp.isActive || !NSApp.keyWindow) return;
        PadMotor *motor = motors[key];
        if (!motor || ![GCController.controllers containsObject:motor.controller]) return stopPad(key);
        GCDeviceHaptics *haptics = motor.controller.haptics;
        if (![haptics.supportedLocalities containsObject:motor.locality]) return stopPad(key);
        NSMutableArray<CHHapticEvent *> *events = [NSMutableArray new];
        for (size_t n = 0; n < count; n++) {
            Pulse p = pulses[n];
            float intensity = MAX(p.low, p.high);
            if (!p.duration || intensity <= 0) continue;
            NSArray *parameters = @[
                [[CHHapticEventParameter alloc] initWithParameterID:CHHapticEventParameterIDHapticIntensity
                                                              value:intensity],
                [[CHHapticEventParameter alloc] initWithParameterID:CHHapticEventParameterIDHapticSharpness
                                                              value:p.high / intensity],
            ];
            [events addObject:[[CHHapticEvent alloc] initWithEventType:CHHapticEventTypeHapticContinuous
                                                            parameters:parameters
                                                          relativeTime:p.at / 1000.0
                                                              duration:p.duration / 1000.0]];
        }
        if (!events.count) return;
        CHHapticPattern *pattern = [[CHHapticPattern alloc] initWithEvents:events parameters:@[] error:nil];
        if (!pattern) return;
        [motor play:pattern on:haptics];
    }
}
