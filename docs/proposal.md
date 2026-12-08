**CENG424 – Embedded System Design**

**Semester Project Proposal**

*Platform: ESP32-based embedded system (ESP32-WROOM-32 DevKit) – use of
the ESP32 approved by the course instructor*

*Development environment: ESP-IDF (C, FreeRTOS) + esptool, via
PlatformIO or VS Code ESP-IDF extension*

# 1. Project Title

**ESP32-Based Wrist Gesture Controller for RPG-Style Abilities**

# 2. Team Information

**Team Name:** PeakDetect

**Members (Name – Student ID):** 220401069 Betül Sarı / 220401028 Ece
Akın / Y250246010 Muhammet Yasin Uysal

**Team Leader:** Yasin Uysal

**Contact Email:** betlsari07@gmail.com

# 3. Project Overview

Motion-controlled games and interactive toys usually rely on cameras or
large consoles. This project builds a compact, wrist-worn gesture
recognizer on an ESP32 microcontroller. It is inspired by the
open-source “Web Shooters” hobby project (ESP32 + MPU-6500) and keeps
its hardware platform, but the firmware is redesigned from scratch as a
deterministic, timer- and interrupt-driven embedded system with an
RPG-style ability set. Intended users are gamers, students and makers
who want a low-cost, low-latency motion controller.

The sensor is an MPU-6500 6-axis IMU (3-axis accelerometer + 3-axis
gyroscope) mounted on the back of the hand and read over I²C at 200 Hz.
The ESP32 removes gravity, filters the data with fixed-point integer
arithmetic and runs a finite-state-machine classifier that recognizes
three wrist gestures, each mapped to an ability: a wrist flick fires a
Web Shot, a sudden upward lift raises an Ice Shield, and a sharp forward
push launches a Fireball. When a gesture is accepted, the system
immediately produces a physical outcome: an ability-specific LED lights
up and a passive buzzer, driven by the ESP32’s hardware LEDC PWM unit,
plays a distinct tone pattern. A push button selects the sensitivity
level and triggers calibration, and the settings are kept in
non-volatile storage (NVS) in flash. A development-only log mode streams
the raw IMU samples over UART so that the gesture thresholds can be
tuned from recorded data. As an optional extension, every recognized
event is sent to a PC (over UART, or directly over the ESP32’s built-in
Wi-Fi), where a SignalR hub forwards it to a game page that renders the
matching visual effect.

An embedded approach is appropriate because gesture detection is
time-critical (fixed 200 Hz sampling period, 60 ms decision window),
needs deterministic hardware timers and interrupts, a small footprint
and low power, and must keep working locally even when no PC or network
is present.

# 4. System Requirements

## 4.1 Functional Requirements

- The system shall sample the MPU-6500 accelerometer and gyroscope at
  200 Hz over I²C.

- The system shall remove gravity and filter the motion data using
  fixed-point integer arithmetic.

- The system shall freeze the gravity estimate during fast wrist
  rotation and while a gesture window is open, so that rotation does not
  leak gravity into the linear acceleration.

- The system shall recognize three gestures: wrist flick (Web Shot),
  sudden upward lift (Ice Shield) and sharp forward push (Fireball).

- The system shall indicate an accepted gesture within 100 ms by
  lighting the ability’s LED and playing its buzzer tone.

- The system shall ignore new gestures during a 500 ms cooldown to
  prevent double triggering.

- The system shall let the user choose Low/Medium/High sensitivity and
  recalibrate with a push button, storing the setting in NVS (flash).

- The system shall send each recognized gesture as one ASCII line over
  UART (115200 baud).

- The system shall provide a development-only raw-data log mode (push
  button held during power-up) that streams every IMU sample over UART
  as a compact binary frame, so that gesture thresholds can be tuned
  offline from recorded data.

- The system shall detect sensor communication failure, signal it with
  the error LED and recover using the watchdog.

## 4.2 Technical Requirements

- **Microcontroller:** ESP32-WROOM-32 module (dual-core Xtensa LX6, up
  to 240 MHz, 520 KB SRAM, 4 MB flash) on a DevKit board with
  USB-to-UART bridge; 3.3 V logic.

- **Physical sensor:** MPU-6500 6-axis IMU (I²C).

- **Physical outcomes:** three ability LEDs and a passive buzzer.

- **ESP32 peripherals:** I²C controller 0, Timer Group 0
  (general-purpose timers), LEDC PWM, GPIO with edge interrupt, UART0,
  NVS (flash), Task Watchdog Timer, GPIO.

- **Software:** Embedded C with ESP-IDF; peripheral setup documented
  down to register level (ESP32 Technical Reference Manual); no Arduino
  libraries.

- **Power:** 5 V from USB or a power bank; the DevKit’s on-board 3.3 V
  regulator supplies both the ESP32 and the MPU-6500 (3V3 pin), with a
  100 nF decoupling capacitor at the sensor. Sensor and MCU share the
  same 3.3 V logic level, so no level shifting is needed.

- **Development tools:** PC-side logging script (Python/pyserial,
  development only) that records and checks the raw IMU frames; not part
  of the final demonstration.

# 5. System Architecture Diagram

<img src="img/media/72e9e36c67515f8d21f931ffa5d5c169ea99f814.png"
style="width:6.66667in;height:1.3125in" />

*Figure 1 – System architecture block diagram*

Figure 1 shows five paths:

- **Sensor/input path:** the MPU-6500 delivers a 14-byte burst to the
  I²C driver every 5 ms (200 Hz, I²C 400 kHz). The push button enters
  separately on GPIO4 (falling-edge interrupt) and only changes the
  sensitivity or starts calibration.

- **Processing path:** fixed-point unit conversion, gyro-bias
  subtraction, gravity removal and filtering feed the gesture FSM, which
  decides Web Shot, Ice Shield, Fireball or reject and then enforces the
  500 ms cooldown.

- **Output path:** the output manager, running from the 1 ms timer tick,
  lights the ability LED on GPIO25/26/27 and starts the LEDC tone on
  GPIO18; neither blocks the sampling task.

- **Supervision:** NVS (sensitivity, gyro bias) and the 500 ms task
  watchdog sit inside the MCU block because they affect start-up and
  fault recovery rather than the normal data flow.

- **Communication path (dashed, optional):** UART0 (or Wi-Fi) sends one
  ASCII event line per accepted gesture to a PC; in development log mode
  UART0 streams raw IMU frames instead. Nothing in the core signal path
  depends on it.

# 6. Hardware Components

Status is given for each part as Required or Optional. All listed
hardware is physical (nothing is simulated).

| **Component** | **Purpose** | **Interface / Pin(s)** | **Required or Optional** |
|----|----|----|----|
| ESP32 DevKit (ESP32-WROOM-32, micro-USB) | Main controller: sampling, classification, outputs | All pins below | Required |
| MPU-6500 IMU breakout | 6-axis motion sensing | I²C: SDA = GPIO21, SCL = GPIO22, AD0 = GND (addr 0x68), VCC = 3V3 | Required |
| Push button | Sensitivity select / calibration | GPIO4, internal pull-up, falling-edge interrupt | Required |
| 3 × LED (green, blue, red) + resistors | Web / Ice / Fire indication | GPIO25, GPIO26, GPIO27; 220 Ω for green/red, 100 Ω for blue (higher forward voltage at 3.3 V) | Required |
| Passive buzzer | Ability-specific tones | GPIO18 (LEDC channel 0) via 100 Ω series resistor | Required |
| NPN transistor (BC547/2N2222) + 1 kΩ base resistor + 1N4148 diode | Buzzer driver, only if an electromagnetic (low-impedance) passive buzzer is used | GPIO18 → 1 kΩ → base; buzzer between 5 V (VIN) and collector; diode across the buzzer | Optional |
| 100 nF ceramic capacitor | Local decoupling of the IMU supply | Across MPU-6500 VCC–GND, close to the breakout | Required |
| 5 V supply (USB or power bank) | Powers the board; on-board 3.3 V regulator powers ESP32 and IMU | Micro-USB / VIN; 3V3 pin → IMU VCC | Required |
| On-board LED | I²C error indication | GPIO2 | Required |
| Breadboards, jumper wires, micro-USB cable | Prototype, power, programming, USB-serial link for raw-data logging | — | Required |
| Wrist strap + power bank | Wearable demo | — | Optional |
| PC bridge + SignalR hub + game page | Real-time visual effects | UART0 (GPIO1/GPIO3 via USB bridge) or ESP32 Wi-Fi | Optional (serial terminal as substitute) |
| PC + Python/pyserial logging script | Records raw IMU frames for threshold tuning and test evidence | UART0 via the board’s USB bridge | Development only (not in the final demo) |

**Pin selection notes:** GPIO21/22 are the ESP32’s default I²C pins.
GPIO25–27 and GPIO18 are general-purpose outputs that are not strapping
pins. GPIO4 has an internal pull-up and is not a strapping pin, so
holding the button during power-up (log mode) does not change the boot
mode. GPIO34–39 are input-only without pull-ups and GPIO6–11 are used by
the flash, so they are avoided. GPIO2 is a strapping pin but is only
used as an output after boot.

# 7. Sensor and Input Design

- **Sensor:** InvenSense MPU-6500 (6-axis MEMS IMU) on a breakout board,
  as in the original Web Shooters project. Supply range 1.71–3.45 V, so
  it is powered directly from the 3.3 V rail.

- **Measured quantities:** linear acceleration and angular rate on three
  axes.

- **Output / resolution:** digital, 16-bit two’s complement per axis.
  Accelerometer ±8 g (ACCEL_CONFIG = 0x10) = 4096 LSB/g; gyroscope ±500
  °/s (GYRO_CONFIG = 0x08) = 65.5 LSB/(°/s).

- **Interface:** I²C Fast-mode 400 kHz, 7-bit address 0x68; burst read
  of registers 0x3B–0x48 (14 bytes: accel, temperature, gyro) every 5
  ms.

- **ESP32 connection:** SDA → GPIO21, SCL → GPIO22, VCC → 3V3, GND, AD0
  → GND. The breakout’s on-board pull-ups (to 3.3 V) are checked; if
  missing, 4.7 kΩ pull-ups to 3.3 V are added (the ESP32’s internal
  pull-ups are too weak for 400 kHz). A 100 nF capacitor decouples the
  supply close to the breakout.

- **Mounting axes:** sensor on the back of the hand: X = toward the
  fingers (forward), Y = lateral (wrist-flick rotation axis), Z = out of
  the back of the hand (up).

- **Signal path:** Hand motion → MPU-6500 MEMS + 16-bit ADC → digital
  I²C data → ESP32 I²C controller → Embedded C processing → gesture
  decision.

- **Calibration – gyro bias:** with the hand held still, 200 samples
  (1 s) per gyro axis are averaged and stored in NVS as the bias. The
  procedure is repeated on every long press of the button and the stored
  values are range-checked on load.

- **Calibration – accelerometer check:** with the board resting flat and
  then on its side, \|a\| must read 1 g ± 5 % (4096 ± 205 LSB at ±8 g)
  and each axis must show about +1 g or 0 g for the expected
  orientation. If an axis deviates more, a per-axis scale correction is
  determined once and stored in NVS next to the gyro bias.

- **Calibration – threshold tuning:** the initial thresholds of Section
  8 are replaced by values derived from recorded data. In raw-data log
  mode (Section 14) each team member performs 20 repetitions of every
  gesture plus 2 min of normal non-gesture movement. Per-axis peaks are
  plotted offline and each threshold is placed between the lowest
  accepted gesture peak and the highest non-gesture peak, keeping a
  margin on both sides. The Low/Medium/High multipliers (×1.3 / ×1.0 /
  ×0.75) are checked against the same data.

# 8. Embedded Processing & Control Logic

- **Data acquisition:** a Timer Group 0 alarm fires every 5 ms; its ISR
  notifies the sampling task (xTaskNotifyFromISR), which is pinned to
  core 1 with the highest application priority and reads the 14-byte
  burst over I²C (≈0.5 ms).

- **Conversion:** gyro bias (from calibration) is subtracted;
  acceleration in mg = raw × 125 / 512; angular rate in 0.1 °/s ≈ raw ×
  20 / 131 (fixed-point integer arithmetic; the ESP32’s FPU is not
  needed, which keeps the results bit-exact with the offline analysis).

- **Gravity removal:** g_est += (a − g_est) \>\> 6 (time constant ≈ 0.3
  s); linear acceleration a_lin = a − g_est. To keep fast wrist rotation
  from leaking gravity into a_lin, g_est is frozen while the summed gyro
  magnitude \|ωx\| + \|ωy\| + \|ωz\| exceeds 150 °/s and during the
  ARMED and WINDOW states, so the whole 60 ms window uses the gravity
  estimate from just before the motion; updating resumes when the hand
  is calm again. The remaining leakage is at most about g·sin(Δθ) for a
  rotation Δθ inside the window and is checked in the
  flick-while-rotating test (Section 16).

- **Decision logic:** FSM IDLE → ARMED (a peak crosses the trigger
  threshold) → WINDOW (collect 12 samples = 60 ms, store per-axis peaks)
  → CLASSIFY → TRIGGER → COOLDOWN (500 ms).

- **Operating modes:** ability modes (Web / Ice / Fire, selected
  automatically by the gesture), sensitivity modes (Low ×1.3 / Medium
  ×1.0 / High ×0.75 on all thresholds; button short press), CALIBRATE
  (long press: 1 s stationary gyro-bias averaging), LOG (development
  only: button held during power-up; raw IMU frames are streamed over
  UART, Section 14).

- **Error handling:** WHO_AM_I (0x75) must read 0x70 at start-up (the ID
  actually read from the purchased board is recorded in the first
  bring-up test and used as the expected value); I²C transactions use a
  2 ms timeout with up to 3 retries and a bus reset, then error LED and
  watchdog reset; saturated samples are discarded; NVS values are
  range-checked on load.

**Gesture rules (Medium sensitivity, initial values – to be tuned with
logged test data as described in Section 7; the recording mode is
defined in Section 14):**

| **Ability (mode)** | **Gesture** | **Detection rule inside the 60 ms window** |
|----|----|----|
| Web Shot | Quick wrist flick | Peak \|ω_y\| ≥ 350 °/s and peak \|a_lin\| \< 1.5 g (rotation-dominant) |
| Ice Shield | Sudden upward lift of the hand | Peak a_lin,z ≥ +1.2 g and z-peak \> 1.5 × x-peak (vertical-dominant) |
| Fireball | Sharp forward push (thrust) | Peak a_lin,x ≥ +1.5 g and x-peak \> 1.5 × z-peak (forward-dominant) |

<img src="img/media/9035a175b51522a2a95e8a2c4eb0b913a58d3f13.png"
style="width:3.125in;height:7.67708in" />

*Figure 2 – System flowchart*

# 9. Physical Outcome / Actuation

Output hardware: three LEDs on GPIO25–27 and a passive buzzer on GPIO18
(LEDC channel 0). Trigger condition: the classifier accepts a gesture
(Section 8). The outcome exists only as a result of sensor data: no
accepted gesture, no LED/tone; the output sequencer runs from the 1 ms
timer tick so the sampling task never blocks.

| **Ability** | **LED** | **Buzzer pattern (LEDC, 50 % duty)** | **UART event** |
|----|----|----|----|
| Web Shot | Green (GPIO25), 300 ms | Single 2 kHz chirp, 80 ms | EVT,WEB,… |
| Ice Shield | Blue (GPIO26), 300 ms | Rising two-tone 1.2 kHz → 2.4 kHz, 2 × 100 ms | EVT,ICE,… |
| Fireball | Red (GPIO27), 300 ms | Falling 4-step sweep 1.5 kHz → 500 Hz, ≈300 ms | EVT,FIRE,… |

**Driver and current budget:** at 3.3 V a green/red LED with 220 Ω draws
≈ 6 mA and the blue LED (forward voltage ≈ 3.0 V) with 100 Ω about 3 mA;
brightness is checked on the real parts. Only one ability LED is on at a
time, the error LED draws ≈ 5 mA and the buzzer is limited to ≤ 20 mA,
so the worst case on the GPIOs is about 30 mA – inside the ESP32 limits
(20 mA recommended, 40 mA maximum per pin). A piezo-type passive buzzer
is driven directly from GPIO18 through a 100 Ω series resistor. An
electromagnetic passive buzzer (low coil resistance) would draw too much
for a GPIO pin and is driven through an NPN transistor (BC547/2N2222, 1
kΩ base resistor) from the 5 V rail, with a 1N4148 flyback diode across
the coil; this also makes it louder. In both cases the buzzer needs the
square wave from the LEDC unit; a DC level produces no sound.

# 10. ESP32 Peripheral Design

The ADC, SPI, DAC and Bluetooth are not used (the sensor is digital, on
I²C). Wi-Fi is used only by the optional extension of Section 15.

| **Peripheral** | **Purpose** | **Why is it needed?** |
|----|----|----|
| GPIO | LED outputs GPIO25/26/27, error LED GPIO2, button input GPIO4 (pull-up) | Drive indicators; read user input |
| I²C controller 0 | Master, 400 kHz, reads MPU-6500 | Digital IMU interface |
| Timer Group 0, Timer 0 (alarm, auto-reload) | 200 Hz sampling tick | Fixed sampling period for gesture timing |
| Timer Group 0, Timer 1 (alarm, auto-reload) | 1 ms system tick: cooldown, output sequencer, debounce, long-press | Non-blocking timing, no delay loops |
| LEDC (PWM), timer 0 + channel 0 | Square-wave tone on GPIO18 | Hardware tone generation, CPU stays free |
| GPIO interrupt | Button falling edge on GPIO4 | Asynchronous user input |
| UART0 | 115200 8N1 gesture event lines; raw IMU frames in log mode | Debug output, threshold-tuning data and optional PC/SignalR link |
| NVS (flash) | Stores sensitivity level and gyro bias | Settings survive power cycles (the ESP32 has no EEPROM) |
| Task Watchdog Timer | 500 ms timeout on the sampling task | Recover from I²C lock-up or software hang |
| FreeRTOS (ESP-IDF) | Sampling task on core 1; optional Wi-Fi on core 0 | Keeps the time-critical path isolated from communication |

# 11. Timing & Event Handling

| **Event** | **Type** | **Mechanism** |
|----|----|----|
| IMU sampling (200 Hz) | Periodic | TG0 Timer 0 alarm ISR notifies the sampling task; the task reads the IMU over I²C |
| System tick (1 ms) | Periodic | TG0 Timer 1 alarm ISR updates cooldown, LED/tone sequencer and debounce counters |
| Gesture window (60 ms) | Derived | 12 samples counted in the sampling task after the trigger |
| Button press | Asynchronous | GPIO4 ISR sets a flag; 30 ms debounce by the 1 ms tick; long press ≥ 1 s = calibration |
| Buzzer tone | Hardware | LEDC generates the square wave; frequency changed with ledc_set_freq() |
| UART event line (≈1.7 ms) | Asynchronous | Written to the UART driver’s TX ring buffer (1 KB), sent by the UART interrupt. Log mode (16-byte frame every 5 ms, ≈1.4 ms on the wire) uses the same buffer; a frame is dropped if the buffer is full so the task never blocks |
| Watchdog | Periodic | esp_task_wdt_reset() once per sampling-task pass |

**Latency budget:** ≤ 5 ms sampling + 60 ms window + \< 1 ms
classification ≈ \< 70 ms from motion peak to LED/buzzer (target \< 100
ms).

# 12. Software Architecture

app_main() → system_init(): GPIO, I²C, TG0 timers, LEDC, UART0, NVS,
TWDT → mpu_init() → load_settings() → read_log_mode() → create
sampling_task (core 1, high priority)

sampling_task: for(;;){ ulTaskNotifyTake(); mpu_read(); process();
gesture_update(); if(log_mode) log_frame(); feedback_update();
button_update(); esp_task_wdt_reset(); }

- **i2c_bus.c / mpu6500.c:** I²C master setup, mpu_init(),
  mpu_read_burst(), bus recovery.

- **dsp.c:** unit conversion, bias subtraction, gravity removal.

- **gesture.c:** FSM, threshold scaling by sensitivity, classify().

- **feedback.c:** LED + tone sequencer, tone_start(freq, ms) sets the
  LEDC frequency and duty.

- **settings.c / uart_evt.c:** NVS load/save with range check; event
  line formatting.

- **log.c:** development-only raw-data frame packer (sync byte 0xA5,
  sequence counter, flags, six int16 values, XOR checksum); enabled only
  when the button is held during power-up.

- **tools/log2csv.py (PC, development only):** reads the frames with
  pyserial, verifies checksum and sequence numbers, writes CSV for
  plotting and threshold analysis.

- **isr.c:** TG0 Timer 0 alarm ISR (task notify), TG0 Timer 1 alarm ISR
  (1 ms tick), GPIO4 ISR (button flag). ISRs are placed in IRAM
  (IRAM_ATTR) and only set flags or send notifications.

- **net.c (optional):** Wi-Fi station + WebSocket client to the SignalR
  hub, running on core 0.

# 13. Register-Level Design

Requirement → peripheral → register → configuration (ESP32 Technical
Reference Manual, APB clock 80 MHz). ESP-IDF driver calls are used in
the code, but each configuration is traced to the registers it writes
and checked against the TRM.

| **Peripheral** | **Register** | **Important Bits/Fields** | **Purpose** |
|----|----|----|----|
| I²C0 | I2C_CTR_REG, I2C_SCL_LOW_PERIOD_REG, I2C_SCL_HIGH_PERIOD_REG, I2C_COMDn_REG, I2C_TO_REG | MS_MODE = 1 (master); SCL low + high ≈ 80 MHz / 400 kHz = 200 APB cycles (≈100 + 100); command list RSTART, WRITE, READ, STOP; TRANS_START; timeout | Fast-mode I²C master |
| Timer Group 0, Timer 0 | TIMG0_T0CONFIG_REG, TIMG0_T0ALARMLO/HI_REG, TIMG0_INT_ENA_TIMERS_REG | DIVIDER = 80 (1 MHz count), INCREASE = 1, AUTORELOAD = 1, ALARM_EN = 1, EN = 1; alarm = 5000 → 5 ms; T0_INT_ENA = 1 | 200 Hz sampling tick |
| Timer Group 0, Timer 1 | TIMG0_T1CONFIG_REG, TIMG0_T1ALARMLO/HI_REG | DIVIDER = 80, AUTORELOAD = 1, ALARM_EN = 1; alarm = 1000 → 1 ms; T1_INT_ENA = 1 | 1 ms system tick |
| LEDC | LEDC_LSTIMER0_CONF_REG, LEDC_LSCH0_CONF0_REG, LEDC_LSCH0_DUTY_REG, LEDC_LSCH0_HPOINT_REG | DUTY_RES = 10 bit; DIV_NUM (10.8 fixed-point) = 80 MHz / (1024 · f), e.g. 2 kHz → 39.06; duty = 512 (50 %); SIG_OUT_EN = 1; PARA_UP to latch | Buzzer tone on GPIO18 |
| GPIO / IO_MUX | GPIO_ENABLE_W1TS_REG, GPIO_OUT_W1TS_REG / W1TC_REG, IO_MUX_GPIO4_REG, GPIO_FUNCn_OUT_SEL_CFG_REG | Enable bits 2, 25, 26, 27 as outputs; set/clear via W1TS/W1TC; GPIO4: FUN_IE = 1, FUN_WPU = 1 (pull-up); GPIO18 routed to LEDC_LS_SIG_OUT0 | LEDs, buzzer pin, button |
| GPIO interrupt | GPIO_PIN4_REG, GPIO_STATUS_W1TC_REG | INT_TYPE = 2 (falling edge), INT_ENA = APP CPU; status cleared in the ISR | Button interrupt |
| UART0 | UART_CLKDIV_REG, UART_CONF0_REG, UART_INT_ENA_REG | CLKDIV = 80 MHz / 115200 = 694 + 7/16 (error \< 0.01 %); BIT_NUM = 3 (8 bit), PARITY_EN = 0, STOP_BIT_NUM = 1; TXFIFO_EMPTY interrupt feeds the TX ring buffer | Event output / raw-data log |
| NVS (flash) | Flash via SPI0/1 cache (managed by the NVS library) | Key–value pairs “sens” (u8) and “bias” (blob, 3 × int16 + scale), written only on change, nvs_commit() | Persistent settings |
| Watchdog (TWDT on TG0 MWDT) | TIMG0_WDTCONFIG0_REG, TIMG0_WDTCONFIG2_REG, TIMG0_WDTFEED_REG, TIMG0_WDTWPROTECT_REG | Unlock with key 0x50D83AA1; WDT_EN = 1; stage-0 timeout 500 ms → panic + system reset; fed by writing WDTFEED | Fault recovery |

# 14. Communication Design

**I²C (ESP32 ↔ MPU-6500):** ESP32 is master, MPU-6500 slave at 0x68.
Configuration writes: PWR_MGMT_1 = 0x01 (PLL clock), SMPLRT_DIV = 4 (1
kHz / 5 = 200 Hz), CONFIG with DLPF_CFG = 2 (≈ 92 Hz gyro bandwidth, 1
kHz internal rate), ACCEL_CONFIG2 = 0x02 (A_DLPF_CFG = 2, ≈ 92 Hz
accelerometer bandwidth), GYRO_CONFIG = 0x08, ACCEL_CONFIG = 0x10; then
14-byte burst reads, big-endian 16-bit values.

**UART (ESP32 → PC):** UART0 through the DevKit’s USB bridge, 115200
8N1, ASCII lines: EVT,\<WEB\|ICE\|FIRE\>,\<peak_mg\>,\<t_ms\>\n (e.g.
EVT,FIRE,2310,48213) and CFG,\<level\> on sensitivity change. ESP-IDF
boot and log messages are disabled in the release build so the port
carries only these lines. Data flow: IMU → ESP32 (decision) → UART → PC.

**Raw-data log (development only, ESP32 → PC):** selected by holding the
button during power-up. 115200 8N1 binary frames of 16 bytes every 5 ms:
sync 0xA5, sequence counter, flags (bits 1:0 = classifier decision: 0
none, 1 WEB, 2 ICE, 3 FIRE), ax, ay, az, gx, gy, gz as little-endian
int16 (12 bytes), and an XOR checksum over bytes 2–15. Load: 16 B × 200
Hz = 3200 B/s ≈ 28 % of the 11 520 B/s capacity of the link. The
classifier and LED/buzzer feedback keep running so recordings can be
compared with the ESP32’s own decisions, while ASCII EVT lines are
suppressed to keep the stream binary-only. Frames go through the UART
driver’s TX ring buffer; if it is full the frame is dropped (the
sequence counter reveals it) so sampling is never delayed.

# 15. IoT / Connectivity Extension

Optional; not part of the core project requirements. Purpose: let the
gestures drive a PC game, as in the original “Web Shooters” demo. Two
variants are possible: (a) a PC bridge (Python/pyserial or .NET) reads
the UART event lines and forwards them to an ASP.NET Core SignalR hub;
(b) the ESP32 connects directly over its built-in Wi-Fi as a WebSocket
client to the SignalR hub, so no cable is needed on the wrist. The hub
pushes the events in real time to a browser/Unity page that plays the
web, ice-shield or fireball effect. Only event lines are transmitted to
the game link (raw IMU frames exist only in the development log mode of
Section 14). The Wi-Fi stack runs on core 0 while the sampling task runs
on core 1, and events are passed through a non-blocking queue, so
sensing, classification, LED/buzzer feedback and settings remain local
and unaffected; without a PC or network the ESP32 behaves identically.

# 16. Testing & Validation Plan

Tests are performed on the breadboard prototype first, then on the
wrist-mounted setup.

| **Test Area** | **Test Method** | **Expected Result** | **Pass/Fail Criterion** |
|----|----|----|----|
| Sensor | Read WHO_AM_I; device at rest on the table; print raw and converted values | WHO_AM_I = 0x70; \|a\| ≈ 1 g; gyro ≈ 0 after calibration | WHO_AM_I = 0x70; \|a\| = 1 g ± 5 %; gyro bias \< 1 °/s |
| Processing | 20 trials per gesture at Medium sensitivity; 2 min of normal arm movement (typing, walking) | Correct ability for each gesture; no spurious triggers | ≥ 90 % correct per gesture; ≤ 1 false trigger in 2 min |
| Actuator | Trigger each ability; check LED and tone; measure GPIO18 frequency | Right LED and tone pattern per ability | Frequency within ± 5 % of target; no wrong LED |
| Timing | Toggle a debug GPIO in the 5 ms timer ISR; measure cooldown; motion-peak-to-LED delay on logic analyzer | 200 Hz sampling; 500 ms cooldown; fast response | 200 Hz ± 1 %; cooldown 500 ± 10 ms; delay \< 100 ms |
| Calibration | Long-press the button with the board still, 5 times; read the stored bias; check accelerometer scale with the board flat and on its side | Bias averaged over 1 s; repeated calibrations agree; accelerometer scale within spec | Gyro bias repeats within ± 0.5 °/s over 5 runs, residual bias \< 1 °/s; \|a\| = 1 g ± 5 % in each orientation |
| Button / debounce | Press the button 50 times (short) and 10 times (long); observe bounce on a logic analyzer | Each short press changes the sensitivity by exactly one step; each long press starts calibration | 0 missed and 0 double transitions in 50 presses; 30 ms debounce; long press recognized at 1.0 s ± 0.1 s |
| Sensitivity levels | 20 trials per gesture and 2 min of normal arm movement at Low and at High sensitivity | Low is harder to trigger, High is easier; thresholds scale ×1.3 / ×0.75 | Low: ≥ 85 % correct, 0 false triggers in 2 min; High: ≥ 90 % correct, ≤ 2 false triggers in 2 min |
| Multi-user | Each of the three team members performs 20 trials per gesture at Medium sensitivity (different hand size and strap tightness) | The gesture set works for more than one person | ≥ 85 % correct per gesture for every user without re-flashing |
| Gravity leakage | Perform wrist flicks while the forearm is rotated by 0°, 30° and 60° about the X axis; log the raw data | Web Shot stays correct; gravity leakage does not create Ice/Fire triggers | Web Shot ≥ 90 % correct at each angle; ≤ 1 wrong Ice/Fire classification in 20 flicks |
| UART events | Capture the UART output on a PC for 20 gestures and for sensitivity changes | Lines follow EVT,\<name\>,\<peak_mg\>,\<t_ms\> and CFG,\<level\> | 20/20 lines parse correctly; no malformed or lost line |
| NVS settings | Change sensitivity, power-cycle 10 times; write an out-of-range value on purpose and restart | Setting and gyro bias are kept; invalid values are replaced by defaults | Setting kept after 10 power cycles; out-of-range value → default (Medium) with no lock-up |
| Raw-data log | Run log mode for 2 min at 200 Hz with the PC script; check checksums and sequence numbers | Continuous stream of 200 frames/s | 0 checksum errors; ≤ 0.1 % dropped frames (24 000 frames); sampling still 200 Hz ± 1 % |
| Fault handling | Disconnect SDA, then SCL, during operation and reconnect; hold SDA low briefly | I²C timeout and 3 retries, error LED, watchdog reset, then normal operation | Error LED within 1 s of the fault; WHO_AM_I check passes and gestures work again within 1 s of reconnecting |
| Wi-Fi isolation (optional) | Run the Wi-Fi/SignalR link while logging the 5 ms tick on a debug pin | Sampling period unaffected by network traffic | 200 Hz ± 1 %; no sampling task overrun |
| System-level | 10-minute wearable session at each sensitivity; with/without PC; power cycle; unplug SDA | Stable operation; settings kept; fault signalled | No lock-up; NVS setting kept; error LED + recovery \< 1 s |

# 17. Expected Challenges & Risk Mitigation

| **Risk** | **Possible Cause** | **Impact** | **Mitigation** |
|----|----|----|----|
| Sensor readings unstable | Noise, vibration, loose wires, gyro bias drift | False or missed gestures | DLPF ≈ 92 Hz, start-up bias calibration, strain-relieved/soldered connections |
| Timing inaccurate | Blocking code, wrong timer divider/alarm, long UART/I²C waits, task preemption | Wrong sample period and window | Hardware timer alarms, sampling task pinned to core 1 with high priority, no delay loops, verify with logic analyzer |
| Actuator does not respond | Wrong LEDC/GPIO routing; passive buzzer needs a square wave, not DC | No audio-visual feedback | Test outputs with stand-alone routines first; scope GPIO18 |
| Gestures confused (Ice vs. Fire) | Similar hand motions; strap rotates the sensor axes | Wrong ability triggered | Axis-dominance ratio test, fixed mounting orientation, tune thresholds with logged data |
| I²C lock-up | Missing/weak pull-ups; loose SDA/SCL; slave holds SDA low | No data | 4.7 kΩ pull-ups to 3.3 V if needed, I²C timeout + bus recovery (9 SCL pulses), watchdog |
| Boot problems | External parts on strapping pins (GPIO0, 2, 5, 12, 15) | Board does not start or enters download mode | Button and LEDs on non-strapping pins; nothing pulled on GPIO12 |
| Button bounce | Mechanical contact bounce on GPIO4 | Several sensitivity changes or a false long press | 30 ms debounce by the 1 ms tick after the ISR flag; the ISR only sets a flag; verified with 50 presses |
| Supply noise / brown-out on the wearable | Power-bank or USB noise, Wi-Fi current peaks (≈ 250 mA), long thin wires | IMU read errors or MCU reset | 100 nF at the IMU, bulk capacitor on 3V3 if needed, short soldered wires, brown-out detector enabled, watchdog recovery; test with the power bank |
| Gravity leakage during wrist rotation | Sensor orientation changes while the hand moves, so a − g_est no longer cancels gravity | Wrong Ice/Fire decision or missed gesture | Freeze g_est during fast rotation and the window, rotation-dominant rule for Web Shot, rotation test at 0°/30°/60°; add a gyro-based complementary filter if needed |
| User and strap variation | Different hand sizes, speeds and strap tightness | Accuracy drops for other users | Tune thresholds with logged data from all three members, three sensitivity levels, mounting marks on the strap, multi-user test |
| NVS corruption or flash wear | Power loss during a write; many writes | Wrong sensitivity or bias after start-up | Write only when the user changes a setting; NVS is wear-levelled and power-loss tolerant; range check with default on load |
| Log overrun | UART bandwidth or TX buffer overflow in log mode | Missing samples, wrong thresholds | Compact 16-byte frames (≈ 28 % of the link), 1 KB TX ring buffer, sequence counter to detect drops, log mode used only for development |
| Buzzer overcurrent | Low-impedance buzzer driven directly from a GPIO pin | Pin damage or MCU reset | 100 Ω series resistor for piezo buzzers; NPN driver with flyback diode for electromagnetic buzzers; measure current before final wiring |

# 18. Development Plan

| **Phase** | **Main Activities** | **Planned Dates** |
|----|----|----|
| 1 | Requirements, system architecture, gesture definitions; ESP-IDF toolchain set-up | Week 1–2 |
| 2 | I²C driver, WHO_AM_I, raw IMU readout | Week 3–4 |
| 3 | LED GPIO control and LEDC buzzer tones | Week 4–5 |
| 4 | 200 Hz and 1 ms hardware timers, sampling task, GPIO button interrupt | Week 5–6 |
| 5 | UART events, raw-data log mode and PC logging script, NVS settings, watchdog | Week 7 |
| 6 | System integration: gesture FSM + feedback, wrist mounting | Week 8–10 |
| 7 | Testing (incl. sensitivity and multi-user tests), debugging, threshold tuning from logged data | Week 11–12 |
| 8 | Final demonstration and documentation (optional Wi-Fi/SignalR demo) | Week 13–14 |

Each phase ends with a short test record (serial log, logic-analyzer or
oscilloscope capture, or photo) saved in a shared Git repository before
the next phase starts.

**Team responsibilities:**

| **Member** | **Primary responsibilities** | **Supporting role** | **Lead phases** |
|----|----|----|----|
| Muhammet Yasin Uysal (Team Leader) | Firmware architecture and integration; ESP-IDF project set-up; I²C driver and MPU-6500 bring-up; hardware timers, sampling task, button interrupt and watchdog; repository and schedule management | Gesture FSM review; final demonstration | 2, 4, 6 |
| Betül Sarı | Signal processing (conversion, bias, gravity removal) and gesture FSM; raw-data log mode and PC logging/plot script; threshold tuning from logged data | Execution of processing, sensitivity and multi-user tests | 5, 6, 7 |
| Ece Akın | Hardware assembly and wiring (IMU, LEDs, buzzer/driver, wrist mounting); feedback module (LED + LEDC tones); NVS settings and UART events; hardware measurements (GPIO18 frequency, timing) | Documentation and test records | 3, 5, 8 |

All members take part in Phases 1, 7 and 8 (requirements, testing,
demonstration and documentation). Assignments are a starting plan and
can be adjusted at the weekly team meeting.

# 19. Innovation / Extension Ideas

- **RPG ability set:** three distinct gestures mapped to Web Shot, Ice
  Shield and Fireball with unique LED/tone feedback.

- **Multiple modes and NVS configuration:** Low/Medium/High sensitivity
  and stored calibration.

- **Combo gestures:** e.g. upward lift followed by a forward push within
  1 s triggers a combined effect.

- **Real-time wireless game link:** ESP32 Wi-Fi → SignalR hub for
  on-screen effects without a cable.

- **Fault detection and low power:** I²C error handling with watchdog;
  optional light-sleep with the MPU-6500 wake-on-motion interrupt as an
  ESP32 wake-up source.

# 20. Expected Learning Outcomes

- Translate a real-world problem into an embedded-system architecture.

- Select and interface an appropriate sensor with a microcontroller.

- Acquire and process sensor data.

- Configure and use ESP32 peripherals.

- Manipulate registers and individual bits.

- Use timers and/or interrupts appropriately.

- Implement Embedded C control logic.

- Control a physical output based on sensor information.

- Debug hardware/software interaction.

- Read and apply information from a microcontroller or peripheral
  datasheet / technical reference manual.

- Test and validate an embedded system systematically.

# 21. Minimum Project Requirements

Every project must satisfy all of the following:

☑ Microcontroller-based embedded system (ESP32 instead of AVR, approved
by the course instructor)

☑ At least one physical sensor

☑ Sensor data processed by the MCU

☑ At least one physical/observable outcome

☑ Embedded C software

☑ At least one MCU peripheral beyond CPU/register basics

☑ A clear sensor → processing → outcome relationship

☑ Hardware testing

☑ System-level validation

Not required:

☐ Internet connection

☐ Wi-Fi

☐ MQTT

☐ Cloud platform

☐ Mobile application

☐ Web dashboard

These may be included as optional extensions, but they are not part of
the core project requirements. In this project the Wi-Fi/SignalR game
link is an optional extension only (Section 15); the core system works
without any network.

## Why this is an embedded-systems project

The central engineering problem is local, real-time interaction with the
physical world. The ESP32 acquires a motion measurement at a fixed 200
Hz from a hardware timer, filters it with integer arithmetic, classifies
the motion inside a 60 ms window and drives LEDs and a
hardware-generated tone within 100 ms – using deterministic timers and
interrupts and a single high-priority task pinned to one core, so the
time-critical path never waits for Wi-Fi, a PC or any other software.
The time-critical behaviour (sampling period, cooldown, latency budget)
can be measured on the hardware, and the system stays fully functional
with no PC, network or game software attached. The optional PC/Wi-Fi
link only reports and reuses events the ESP32 has already decided.

## Core Design Loop

**SENSE → PROCESS → DECIDE → ACT → MEASURE AGAIN**

- **SENSE:** MPU-6500 burst read over I²C every 5 ms (hardware timer
  tick).

- **PROCESS:** unit conversion, gyro-bias subtraction, gravity removal
  and filtering in integer arithmetic.

- **DECIDE:** FSM IDLE → ARMED → WINDOW → CLASSIFY with
  sensitivity-scaled thresholds.

- **ACT:** ability LED (300 ms), LEDC tone and UART event line.

- **MEASURE AGAIN:** 500 ms cooldown, return to IDLE and continue
  sampling at 200 Hz while the watchdog supervises the task.
