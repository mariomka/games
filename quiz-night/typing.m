// The engine consumes keyboard events as physical keys. Only while editing a name,
// also keep the characters AppKit composed for this window with the current layout.
#import <AppKit/AppKit.h>

static NSMutableString *typed;

@interface QuizApplication : NSApplication
@end

@implementation QuizApplication
- (NSEvent *)nextEventMatchingMask:(NSEventMask)mask
                         untilDate:(NSDate *)until
                            inMode:(NSRunLoopMode)mode
                           dequeue:(BOOL)dequeue {
    NSEvent *event = [super nextEventMatchingMask:mask untilDate:until inMode:mode dequeue:dequeue];
    if (typed && dequeue && event.type == NSEventTypeKeyDown &&
        !(event.modifierFlags & (NSEventModifierFlagCommand | NSEventModifierFlagControl))) {
        if (event.keyCode == 36 || event.keyCode == 76) {
            if (!event.isARepeat) [typed appendString:@"\r"];
        } else if (event.keyCode == 51)
            [typed appendString:@"\b"];
        else if (event.characters.length)
            [typed appendString:event.characters];
    }
    return event;
}
@end

void quiz_prepare(void) {
    @autoreleasepool {
        NSProcessInfo.processInfo.processName = @"¡Lo tengo!";
        [QuizApplication sharedApplication];
        NSBundle *bundle = NSBundle.mainBundle;
        if ([bundle.bundlePath.pathExtension isEqualToString:@"app"])
            [NSFileManager.defaultManager changeCurrentDirectoryPath:bundle.resourcePath];
    }
}

void quiz_edit_name(void) { typed = [NSMutableString new]; }

uint64_t quiz_take_name(uint8_t *buffer, size_t capacity) {
    @autoreleasepool {
        NSData *bytes = [typed.precomposedStringWithCanonicalMapping dataUsingEncoding:NSUTF8StringEncoding];
        typed = nil;
        NSUInteger count = MIN(bytes.length, capacity);
        [bytes getBytes:buffer length:count];
        return count;
    }
}
