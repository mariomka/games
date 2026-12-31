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
    dispatch_async(_queue, ^{
      if (self.ticket != ticket) return;
      if (!self->_engine) {
          self->_engine = [haptics createEngineWithLocality:GCHapticsLocalityDefault];
          self->_engine.playsHapticsOnly = YES;
          self->_engine.autoShutdownEnabled = YES;
      }
      if (![self->_engine startAndReturnError:nil]) {
          self->_engine = nil;
          return;
      }
      [self->_player stopAtTime:CHHapticTimeImmediate error:nil];
      self->_player = [self->_engine createPlayerWithPattern:pattern error:nil];
      if (self.ticket != ticket || CACurrentMediaTime() - requested > 0.1) return;
      if (![self->_player startAtTime:CHHapticTimeImmediate error:nil]) {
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

void engine_host_vibrate(uint64_t padID, const Pulse *pulses, size_t count) {
    @autoreleasepool {
        NSNumber *key = @(padID);
        if (!count) return stopPad(key);
        if (!NSApp.isActive || !NSApp.keyWindow) return;
        GCDeviceHaptics *haptics = nil;
        for (GCController *pad in GCController.controllers) {
            if ((uint64_t)(uintptr_t)pad != padID || [pad.productCategory hasPrefix:@"Nintendo Switch Joy-Con"])
                continue;
            haptics = pad.haptics;
            break;
        }
        if (!haptics) return;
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
        if (!motors) motors = [NSMutableDictionary new];
        if (!motors[key]) motors[key] = [PadMotor new];
        [motors[key] play:pattern on:haptics];
    }
}
