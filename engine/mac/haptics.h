#pragma once

#include "types.h"

// A missing snapshot silences every pad, even if the frame loop has stopped.
void keepControllerHaptics(const Snapshot *snapshot);
