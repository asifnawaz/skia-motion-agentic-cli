public final class SkacNativeSmoke {
  private static native int run();
  public static void main(String[] args) {
    System.load(args[0]);
    int result = run();
    if (result != 0) throw new AssertionError("native smoke result: " + result);
  }
}
