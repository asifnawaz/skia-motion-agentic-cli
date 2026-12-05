#include <fbjni/fbjni.h>
int skacJsiSmoke();
extern "C" JNIEXPORT jint JNICALL JNI_OnLoad(JavaVM* vm, void*) {
  return facebook::jni::initialize(vm, [] {});
}
extern "C" JNIEXPORT jint JNICALL Java_SkacNativeSmoke_run(JNIEnv*, jclass) { return skacJsiSmoke(); }
