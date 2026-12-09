# button_reg - Adım 5.7 bring-up (ayrı ESP-IDF projesi)
#
# Bileşenler ana firmware'den gelir: firmware/components (yol bu dosyaya göre çözülür).
# Yalnızca main ve onun REQUIRES ile istediği bileşenler derlenir (set(COMPONENTS main)).
cmake_minimum_required(VERSION 3.16)

set(EXTRA_COMPONENT_DIRS "${CMAKE_CURRENT_LIST_DIR}/../../firmware/components")
set(COMPONENTS main)

include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(button_reg)
