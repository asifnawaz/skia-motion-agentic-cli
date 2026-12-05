#include "track_sampler_jsi.h"
#include "track_sampler.h"
#include <jsi/jsi.h>

#include <array>
#include <cmath>
#include <cstring>
#include <limits>
#include <memory>
#include <stdexcept>
#include <string>
#include <utility>
#include <vector>

namespace skac {
namespace {
using namespace facebook;
struct SamplerHost final : jsi::HostObject {
  SamplerHost(TrackSampler sampler, std::vector<std::string> names)
      : sampler(std::move(sampler)), names(std::move(names)) {}
  const TrackSampler sampler;
  const std::vector<std::string> names;

  jsi::Value get(jsi::Runtime& rt, const jsi::PropNameID& prop) override {
    const auto method = prop.utf8(rt);
    if (method == "sampleInto") {
      return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, "sampleInto"), 2,
        [](jsi::Runtime& rt, const jsi::Value& self, const jsi::Value* args, std::size_t count) -> jsi::Value {
          if (count != 2 || !args[0].isNumber() || !self.isObject() || !self.asObject(rt).isHostObject<SamplerHost>(rt) ||
              !args[1].isObject() || !args[1].asObject(rt).isArrayBuffer(rt))
            throw jsi::JSError(rt, "sampleInto requires a Skac sampler, numeric time and ArrayBuffer");
          const auto host = self.asObject(rt).getHostObject<SamplerHost>(rt);
          const auto n = host->sampler.size();
          auto buffer = args[1].asObject(rt).getArrayBuffer(rt);
          const auto bytes = buffer.size(rt);
          if (bytes % sizeof(double) != 0 || bytes / sizeof(double) != n)
            throw jsi::JSError(rt, "Invalid Skac pose buffer size");
          if (bytes == 0) return jsi::Value::undefined();
          auto* data = buffer.data(rt);
          if (!data) throw jsi::JSError(rt, "Invalid Skac pose buffer storage");
          // JS ArrayBuffer storage is bytes, not necessarily aligned live doubles.
          // Use the same no-heap path as sample() for ordinary clips.
          std::array<double, 256> local;
          std::vector<double> overflow;
          if (n > local.size()) overflow.resize(n);
          auto* values = n <= local.size() ? local.data() : overflow.data();
          if (!host->sampler.sample(args[0].asNumber(), values, n))
            throw jsi::JSError(rt, "Invalid Skac pose output buffer");
          std::memcpy(data, values, bytes);
          return jsi::Value::undefined();
        });
    }
    if (method != "sample") return jsi::Value::undefined();
    return jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, "sample"), 1,
      [](jsi::Runtime& rt, const jsi::Value& self, const jsi::Value* args, std::size_t count) -> jsi::Value {
        if (count != 1 || !args[0].isNumber() || !self.isObject() || !self.asObject(rt).isHostObject<SamplerHost>(rt))
          throw jsi::JSError(rt, "sample requires a Skac sampler and one numeric time");
        const auto host = self.asObject(rt).getHostObject<SamplerHost>(rt);
        constexpr std::size_t stackCapacity = 256;
        std::array<double, stackCapacity> local;
        std::vector<double> overflow;
        const auto n = host->sampler.size();
        if (n > stackCapacity) overflow.resize(n);
        auto* values = n <= stackCapacity ? local.data() : overflow.data();
        if (!host->sampler.sample(args[0].asNumber(), values, n))
          throw jsi::JSError(rt, "Invalid Skac pose output buffer");
        jsi::Object pose(rt);
        for (std::size_t i = 0; i < n; ++i)
          pose.setProperty(rt, jsi::PropNameID::forUtf8(rt, host->names[i]), values[i]);
        return pose;
      });
  }
};
}  // namespace

void installTrackSampler(facebook::jsi::Runtime& rt) {
  using namespace facebook;
  constexpr auto name = "__skacCreateTrackSamplerV1";
  rt.global().setProperty(rt, name, jsi::Function::createFromHostFunction(rt, jsi::PropNameID::forAscii(rt, name), 3,
    [](jsi::Runtime& rt, const jsi::Value&, const jsi::Value* args, std::size_t count) -> jsi::Value {
      if (count != 3) throw jsi::JSError(rt, "Skac sampler expects names, keys, offsets");
      for (std::size_t i = 0; i < count; ++i)
        if (!args[i].isObject() || !args[i].asObject(rt).isArray(rt))
          throw jsi::JSError(rt, "Skac sampler expects plain arrays");
      const auto names = args[0].asObject(rt).asArray(rt);
      const auto keys = args[1].asObject(rt).asArray(rt);
      const auto offsets = args[2].asObject(rt).asArray(rt);
      if (offsets.size(rt) != names.size(rt) + 1) throw jsi::JSError(rt, "Skac track name/offset mismatch");
      std::vector<std::string> labels;
      std::vector<double> triples;
      std::vector<unsigned> starts;
      labels.reserve(names.size(rt));
      triples.reserve(keys.size(rt));
      starts.reserve(offsets.size(rt));
      for (std::size_t i = 0; i < names.size(rt); ++i) labels.push_back(names.getValueAtIndex(rt, i).asString(rt).utf8(rt));
      for (std::size_t i = 0; i < keys.size(rt); ++i) triples.push_back(keys.getValueAtIndex(rt, i).asNumber());
      for (std::size_t i = 0; i < offsets.size(rt); ++i) {
        const double offset = offsets.getValueAtIndex(rt, i).asNumber();
        if (!(offset >= 0 && offset <= std::numeric_limits<unsigned>::max()) || std::trunc(offset) != offset)
          throw jsi::JSError(rt, "Skac offset must be an unsigned integer");
        starts.push_back(static_cast<unsigned>(offset));
      }
      try {
        return jsi::Object::createFromHostObject(rt, std::make_shared<SamplerHost>(
          TrackSampler(std::move(triples), std::move(starts)), std::move(labels)));
      } catch (const std::invalid_argument& err) {
        throw jsi::JSError(rt, err.what());
      }
    }));
}
}  // namespace skac
