#pragma once

#include "types.h"

// Run after the sideways pads have joined. Each side has its own game identity.
void matchControllerHaptics(Snapshot *snapshot, uint64_t left, uint64_t right, bool ready, bool report);

// A missing snapshot silences every pad, even if the frame loop has stopped.
void keepControllerHaptics(const Snapshot *snapshot);
