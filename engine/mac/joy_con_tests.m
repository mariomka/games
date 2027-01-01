// The reports of real Joy-Con through the callbacks of HID, with pretended devices and no window.
#include "host.m"
#include <assert.h>

@interface ActiveApp : NSApplication
@end
@implementation ActiveApp
- (BOOL)isActive {
    return YES;
}
@end

static IOHIDDeviceRef halves[2] = {(IOHIDDeviceRef)0x10, (IOHIDDeviceRef)0x20};

static void come(int side) {
    for (int j = 0; j < JOY_CON_CAPACITY; j++) {
        if (joyCons[j].last.serial) continue;
        joyCons[j] = (JoyConSlot){.device = halves[side], .last = {.serial = side + 1, .product = 0x2006 + side}};
        return;
    }
}

static void stream(int side, uint32_t buttons, uint32_t stick) {
    uint8_t report[49] = {0x30, 0, 0, buttons, buttons >> 8, buttons >> 16};
    for (int at = 6; at <= 9; at += 3)
        for (int i = 0; i < 3; i++)
            report[at + i] = stick >> (8 * i);
    joyConSpoke(NULL, kIOReturnSuccess, halves[side], kIOHIDReportTypeInput, 0x30, report, sizeof report);
}

static void change(int side, uint32_t buttons, uint8_t hat) {
    uint8_t report[12] = {0x3f, buttons, buttons >> 8, hat, 0, 0x80, 0, 0x80, 0, 0x80, 0, 0x80};
    joyConSpoke(NULL, kIOReturnSuccess, halves[side], kIOHIDReportTypeInput, 0x3f, report, sizeof report);
}

// As if the last word of each had been a while ago.
static void age(void) {
    for (int j = 0; j < JOY_CON_CAPACITY; j++)
        joyCons[j].heard -= 10;
}

static JoyCon only(void) {
    Snapshot s = {0};
    readJoyCons(&s);
    assert(s.joy_con_count == 1);
    return s.joy_cons[0];
}

static const uint32_t CENTRE = 0x800800;
static const uint32_t HELD[2] = {0x080000, 0x08};

static void checkSurvivor(int side) {
    int other = 1 - side;
    memset(joyCons, 0, sizeof joyCons);
    come(0);
    come(1);
    stream(other, 0, CENTRE);
    stream(side, HELD[side], CENTRE);
    joyConWent(NULL, kIOReturnSuccess, NULL, halves[other]);
    // A last report of the old kind can still be on its way.
    stream(side, HELD[side], CENTRE);
    age();
    JoyCon held = only();
    assert(held.serial == (uint64_t)side + 1 && held.buttons == HELD[side] && held.silence < 0);

    change(side, 0, 8);
    age();
    JoyCon released = only();
    assert(released.serial == held.serial && !released.buttons && released.stick == (JOY_CON_HAT | 8) &&
           released.silence < 0);
    change(side, 0x4001, 2);
    age();
    JoyCon pressed = only();
    assert(pressed.buttons == 0x4001 && pressed.stick == (JOY_CON_HAT | 2) && pressed.silence < 0);

    // The other half returns before this one goes back to constant reports.
    come(other);
    age();
    Snapshot s = {0};
    readJoyCons(&s);
    assert(s.joy_con_count == 2);
    for (int j = 0; j < 2; j++)
        if (s.joy_cons[j].serial == held.serial) assert(s.joy_cons[j].buttons == 0x4001 && s.joy_cons[j].silence < 0);
    stream(side, HELD[side], CENTRE);
    stream(other, 0, CENTRE);
    age();
    s = (Snapshot){0};
    readJoyCons(&s);
    for (int j = 0; j < 2; j++)
        assert(s.joy_cons[j].silence > 9);

    joyConWent(NULL, kIOReturnSuccess, NULL, halves[0]);
    joyConWent(NULL, kIOReturnSuccess, NULL, halves[1]);
    s = (Snapshot){0};
    readJoyCons(&s);
    assert(!s.joy_con_count);
}

int main(void) {
    @autoreleasepool {
        [ActiveApp sharedApplication];
        checkSurvivor(0);
        checkSurvivor(1);
        memset(joyCons, 0, sizeof joyCons);
        come(1);
        assert(only().silence > 1);
        // One that never spoke has nothing to keep.
        come(0);
        joyConWent(NULL, kIOReturnSuccess, NULL, halves[0]);
        assert(only().silence > 1);
        puts("Either Joy-Con goes on alone, keeps what it holds and takes the other one back.");
    }
}
