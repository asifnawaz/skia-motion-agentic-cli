
# Lab-only: optimisation, no change to NDEBUG or thread checks.
target_compile_options(worklets PRIVATE $<$<CONFIG:Debug>:-O2>)
