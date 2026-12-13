#pragma once
#include <cstdint>
#include <optional>

namespace skac::qa {
// A native one-frame-at-a-time cursor. The renderer owns this on one thread;
// the host sends its debounced start/seek/pause commands by generation.
class FrameCursor final {
public:
  struct Frame { uint64_t generation; int64_t ordinal; double mediaMs; };

  explicit FrameCursor(int fps=30) : fps_(fps>=1&&fps<=120?fps:30) {}

  bool start(uint64_t generation, int64_t anchorNs, uint32_t mediaStartMs,
             uint32_t mediaEndMs) noexcept {
    if (generation <= generation_ || anchorNs<0 || mediaEndMs<mediaStartMs ||
        mediaEndMs>120'000) return false;
    generation_=generation; anchorNs_=anchorNs; startMs_=mediaStartMs;
    endMs_=mediaEndMs; committed_=-2; live_=true;
    return true;
  }

  void stop(uint64_t generation) noexcept {
    if (generation==generation_)live_=false;
  }

  std::optional<Frame> pending(int64_t nowNs, unsigned queued, bool ready) const noexcept {
    if (!live_ || !ready || queued>=2 || nowNs<anchorNs_)return {};
    const auto elapsed=nowNs-anchorNs_;
    const auto durationNs=int64_t(endMs_-startMs_)*1'000'000;
    if(elapsed>=durationNs) return Frame{generation_,-1,double(endMs_)};
    const auto ordinal=elapsed*fps_/1'000'000'000LL;
    if(ordinal<=committed_)return {};
    return Frame{generation_,ordinal,startMs_+ordinal*1000./fps_};
  }

  // Record a pose only once it is accepted by the GPU queue. Drop obsolete
  // reservations on seek/generation change, but never drop GPU recordings.
  bool commit(Frame f) noexcept {
    if (!live_ || f.generation!=generation_)return false;
    if (f.ordinal==-1){live_=false;return true;}
    if(f.ordinal<0||f.ordinal<=committed_)return false;
    committed_=f.ordinal;
    return true;
  }
private:
  int fps_;
  uint64_t generation_=0;
  int64_t anchorNs_=0;
  uint32_t startMs_=0,endMs_=0;
  int64_t committed_=-2;
  bool live_=false;
};
}
