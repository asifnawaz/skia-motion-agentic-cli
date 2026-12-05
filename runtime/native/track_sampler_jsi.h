#pragma once
namespace facebook::jsi { class Runtime; }

namespace skac {
// Install on the RN JS runtime before preparing an asset. The factory returns an
// immutable HostObject whose sample method also works on the UI worklet runtime.
void installTrackSampler(facebook::jsi::Runtime& runtime);
}  // namespace skac
