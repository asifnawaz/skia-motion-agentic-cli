// Node-only adapter for testing the production C++ core against the real TS runtime.
#include "../../runtime/native/track_sampler.h"
#include <node_api.h>
#include <array>
#include <memory>
#include <cstring>
#include <string>
#include <utility>

#define CHECK(call) do { if ((call) != napi_ok) { napi_throw_error(env, nullptr, #call); return nullptr; } } while (0)

namespace {
struct Fixture {
  skac::TrackSampler sampler;
  std::vector<std::string> names;
};
napi_value sample(napi_env env, napi_callback_info info) {
  size_t count = 1;
  napi_value arg, pose;
  double time;
  void* data = nullptr;
  CHECK(napi_get_cb_info(env, info, &count, &arg, nullptr, &data));
  CHECK(napi_get_value_double(env, arg, &time));
  auto& f = *static_cast<Fixture*>(data);
  const auto size = f.sampler.size();
  std::array<double, 256> scratch;
  std::vector<double> overflow;
  if (size > scratch.size()) overflow.resize(size);
  auto* values = size <= scratch.size() ? scratch.data() : overflow.data();
  if (!f.sampler.sample(time, values, size)) {
    napi_throw_error(env, nullptr, "Invalid Skac fixture output buffer");
    return nullptr;
  }
  CHECK(napi_create_object(env, &pose));
  for (size_t i = 0; i < size; ++i) {
    napi_value value;
    CHECK(napi_create_double(env, values[i], &value));
    CHECK(napi_set_named_property(env, pose, f.names[i].c_str(), value));
  }
  return pose;
}
napi_value sampleInto(napi_env env, napi_callback_info info) {
  size_t count = 2;
  napi_value args[2], undef;
  double time;
  void* raw;
  void* data = nullptr;
  std::size_t bytes = 0;
  CHECK(napi_get_cb_info(env, info, &count, args, nullptr, &raw));
  CHECK(napi_get_value_double(env, args[0], &time));
  CHECK(napi_get_arraybuffer_info(env, args[1], &data, &bytes));
  const auto& sampler = *static_cast<skac::TrackSampler*>(raw);
  if (bytes != sampler.size() * sizeof(double) || (bytes && !data)) {
    napi_throw_range_error(env, nullptr, "Invalid Skac pose buffer size");
    return nullptr;
  }
  const auto size = sampler.size();
  std::array<double, 256> scratch;
  std::vector<double> overflow;
  if (size > scratch.size()) overflow.resize(size);
  auto* values = size <= scratch.size() ? scratch.data() : overflow.data();
  if (!sampler.sample(time, values, size)) {
    napi_throw_error(env, nullptr, "Invalid Skac fixture output buffer");
    return nullptr;
  }
  if (bytes) std::memcpy(data, values, bytes);
  CHECK(napi_get_undefined(env, &undef));
  return undef;
}
napi_value make(napi_env env, napi_callback_info info) {
  size_t count = 3;
  napi_value args[3];
  CHECK(napi_get_cb_info(env, info, &count, args, nullptr, nullptr));
  uint32_t n, k, o;
  CHECK(napi_get_array_length(env, args[0], &n));
  CHECK(napi_get_array_length(env, args[1], &k));
  CHECK(napi_get_array_length(env, args[2], &o));
  std::vector<std::string> names;
  std::vector<double> keys(k);
  std::vector<unsigned> offsets(o);
  for (uint32_t i = 0; i < n; ++i) {
    napi_value value;
    size_t size;
    CHECK(napi_get_element(env, args[0], i, &value));
    CHECK(napi_get_value_string_utf8(env, value, nullptr, 0, &size));
    std::string name(size + 1, '\0');
    CHECK(napi_get_value_string_utf8(env, value, name.data(), name.size(), &size));
    name.resize(size);
    names.push_back(std::move(name));
  }
  for (uint32_t i = 0; i < k; ++i) {
    napi_value value;
    CHECK(napi_get_element(env, args[1], i, &value));
    CHECK(napi_get_value_double(env, value, &keys[i]));
  }
  for (uint32_t i = 0; i < o; ++i) {
    napi_value value;
    CHECK(napi_get_element(env, args[2], i, &value));
    CHECK(napi_get_value_uint32(env, value, &offsets[i]));
  }
  try {
    auto f = std::make_unique<Fixture>(Fixture{skac::TrackSampler(std::move(keys), std::move(offsets)), std::move(names)});
    if (f->sampler.size() != f->names.size()) {
      napi_throw_range_error(env, nullptr, "fixture name/track mismatch");
      return nullptr;
    }
    napi_value host, fn;
    CHECK(napi_create_object(env, &host));
    CHECK(napi_create_function(env, "sample", NAPI_AUTO_LENGTH, sample, f.get(), &fn));
    CHECK(napi_set_named_property(env, host, "sample", fn));
    CHECK(napi_add_finalizer(env, fn, f.get(), [](napi_env, void* ptr, void*) { delete static_cast<Fixture*>(ptr); }, nullptr, nullptr));
    auto indexed = std::make_unique<skac::TrackSampler>(f->sampler);
    f.release();
    CHECK(napi_create_function(env, "sampleInto", NAPI_AUTO_LENGTH, sampleInto, indexed.get(), &fn));
    CHECK(napi_add_finalizer(env, fn, indexed.get(), [](napi_env, void* ptr, void*) {
      delete static_cast<skac::TrackSampler*>(ptr);
    }, nullptr, nullptr));
    indexed.release();
    CHECK(napi_set_named_property(env, host, "sampleInto", fn));
    return host;
  } catch (const std::exception& err) {
    napi_throw_range_error(env, nullptr, err.what());
    return nullptr;
  }
}
}  // namespace
NAPI_MODULE_INIT() {
  napi_value fn;
  CHECK(napi_create_function(env, "make", NAPI_AUTO_LENGTH, make, nullptr, &fn));
  CHECK(napi_set_named_property(env, exports, "make", fn));
  return exports;
}
