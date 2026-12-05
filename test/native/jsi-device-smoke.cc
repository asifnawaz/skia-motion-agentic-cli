// Exercise the production JSI binding in two Hermes runtimes on Android, without an RN app.
#include "../../runtime/native/track_sampler_jsi.h"
#include <hermes/hermes.h>
#include <jsi/jsi.h>
#include <cmath>
#include <cstdio>
#include <memory>

using namespace facebook;
jsi::Value evaluate(jsi::Runtime& rt, const char* source) {
  return rt.evaluateJavaScript(std::make_shared<jsi::StringBuffer>(source), "skac-sampler-smoke.js");
}
int skacJsiSmoke() {
  std::shared_ptr<jsi::HostObject> native;
  {
    auto rt = facebook::hermes::makeHermesRuntime();
    skac::installTrackSampler(*rt);
    auto v = evaluate(*rt, "__skacCreateTrackSamplerV1(['lid'], [0,0,0,100,10,3], [0,2])");
    native = v.asObject(*rt).getHostObject(*rt);
  }
  // No JavaScript values from the original runtime remain alive. The same C++
  // object is attached in a fresh runtime, as Worklets does for HostObjects.
  auto ui = facebook::hermes::makeHermesRuntime();
  ui->global().setProperty(*ui, "sampler", jsi::Object::createFromHostObject(*ui, std::move(native)));
  const auto midpoint = evaluate(*ui, "sampler.sample(50).lid").asNumber();
  if (std::abs(midpoint - 5.95970703874455) > 1e-9) return 1;
  if (evaluate(*ui, "sampler.sample(100).lid").asNumber() != 10) return 2;
  const auto indexed = evaluate(*ui, "const out=new Float64Array(1); sampler.sampleInto(50,out.buffer); out[0]").asNumber();
  if (indexed != midpoint) return 3;
  if (!evaluate(*ui, "(()=>{try{sampler.sampleInto(50,new ArrayBuffer(4));return false}catch(e){return true}})()").getBool()) return 4;
  std::puts("Native object and indexed samplers passed in two Hermes runtimes");
  return 0;
}
