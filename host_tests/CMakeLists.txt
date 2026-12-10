cmake_minimum_required(VERSION 3.16)
project(peakdetect_host_tests C)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)

# --- Unity test kütüphanesi (GitHub'dan otomatik indirilir) ---
include(FetchContent)
FetchContent_Declare(
    unity
    GIT_REPOSITORY https://github.com/ThrowTheSwitch/Unity.git
    GIT_TAG        v2.6.0
)
FetchContent_MakeAvailable(unity)

# --- Firmware'in core bileşeni, ESP-IDF olmadan ---
set(CORE_DIR ${CMAKE_CURRENT_SOURCE_DIR}/../firmware/components/core)
file(GLOB CORE_SOURCES CONFIGURE_DEPENDS ${CORE_DIR}/*.c)

add_library(core STATIC ${CORE_SOURCES})
target_include_directories(core PUBLIC ${CORE_DIR}/include)
target_compile_options(core PRIVATE -Wall -Wextra)

# --- Yardımcı kütüphaneler (sadece PC) ---
add_library(signals STATIC signals.c)          # 3.8 yapay sinyal üreteci
target_link_libraries(signals PUBLIC core m)
target_compile_options(signals PRIVATE -Wall -Wextra)

add_library(replay_lib STATIC replay.c)        # 3.9 kayıt oynatıcı
target_link_libraries(replay_lib PUBLIC core)
target_compile_options(replay_lib PRIVATE -Wall -Wextra)

# --- Testler ---
enable_testing()

# Yeni bir test eklemek için: pd_add_test(test_xxx [ek kütüphaneler...])
function(pd_add_test name)
    add_executable(${name} ${name}.c)
    target_link_libraries(${name} PRIVATE core unity ${ARGN})
    target_compile_options(${name} PRIVATE -Wall -Wextra)
    add_test(NAME ${name} COMMAND ${name})
endfunction()

pd_add_test(test_sanity)
pd_add_test(test_crc16)
pd_add_test(test_frame_codec)
pd_add_test(test_imu_convert)
pd_add_test(test_sensitivity)
pd_add_test(test_gravity_filter)
pd_add_test(test_gesture_classifier)
pd_add_test(test_gesture_detector signals)
pd_add_test(test_replay replay_lib signals)
pd_add_test(test_aim_tracker signals)
pd_add_test(test_calibration signals)
pd_add_test(test_event_reporter)
pd_add_test(test_button_handler)
pd_add_test(test_feedback_player)
pd_add_test(test_app_mode)
pd_add_test(test_fault_monitor)
pd_add_test(test_raw_logger)
pd_add_test(test_settings_codec)
pd_add_test(test_cmd_parser)

# --- Komut satırı programları ---
add_executable(replay replay_main.c)            # replay <csv> [--sens] [--all] [-o]
target_link_libraries(replay PRIVATE replay_lib)

add_executable(gen_signals gen_signals.c)       # gen_signals <cikti.csv>
target_link_libraries(gen_signals PRIVATE signals)

# Uçtan uca: gen_signals -> replay (komut satırı programları gerçekten çalışıyor mu)
add_test(NAME cli_gen_signals COMMAND gen_signals demo.csv demo.bin)
add_test(NAME cli_replay COMMAND replay demo.csv)
set_tests_properties(cli_replay PROPERTIES
    DEPENDS cli_gen_signals
    PASS_REGULAR_EXPRESSION "1[0-9][0-9][0-9],WEB.*3[0-9][0-9][0-9],ICE.*5[0-9][0-9][0-9],FIRE")
add_test(NAME cli_replay_th COMMAND replay demo.csv --th fire_a_min=9000)
set_tests_properties(cli_replay_th PROPERTIES
    DEPENDS cli_gen_signals
    # stdout (olaylar) ve stderr (özet) sırası platforma göre değişir: iki sıra da kabul
    PASS_REGULAR_EXPRESSION "1[0-9][0-9][0-9],WEB.*3[0-9][0-9][0-9],ICE.*FIRE: 0|FIRE: 0.*1[0-9][0-9][0-9],WEB.*3[0-9][0-9][0-9],ICE"
    FAIL_REGULAR_EXPRESSION ",FIRE,")
