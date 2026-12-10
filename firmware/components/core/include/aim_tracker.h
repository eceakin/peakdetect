/*
 * aim_tracker.h - bileğin baktığı yön (nişan): AIM satırının yaw / pitch değerleri
 *
 * Girdi : her 5 ms'de bir imu_sample_t (bias çıkarılmış) + hareket penceresi açık mı
 * Çıktı : yaw ve pitch, 0.1° (docs/protocol.md Sürüm 2, AIM satırı)
 *
 * Eksenler (pd_types.h; sensör elin sırtında, avuç aşağı):
 *   X parmaklara (ileri), Y sola, Z elin sırtından yukarı. Sağ el kuralına göre:
 *     sağa dönüş  -> w_z negatif   => yaw hızı   = -w_z
 *     yukarı bakış -> w_y negatif  => pitch hızı = -w_y
 *     yukarı bakarken yerçekimi X'e +g·sin(θ) bindirir => pitch_acc = atan2(a_x, √(a_y²+a_z²))
 *   Sensör farklı yönde takıldıysa PD_AIM_YAW_SIGN / PD_AIM_PITCH_SIGN ile çevrilir (D2:
 *   gerçek kartla doğrulanacak). Bu çarpanlar iç hesaba girer; aralık kuralları bozulmaz.
 *
 * Hesap:
 *   yaw   : yalnızca jiroskoptan (pusula yok). Ölü bölge altındaki hız sayılmaz (bias kalıntısı
 *           yavaş kaymasın). [-180.0°, +179.9°] aralığında sarar.
 *   pitch : tümleyen filtre. Jiroskopla toplanır, ivme |a| ≈ 1 g iken (el hızlanmıyorken)
 *           ivmeden bulunan mutlak açıya doğru yavaşça çekilir: kayma birikmez.
 *   İç birim: 0.1° / PD_SAMPLE_HZ. Her örnekte w (0.1 dps) doğrudan eklenir; bölme yalnızca
 *   çıktıda yapılır, yuvarlama hatası birikmez.
 *
 * Sıfır noktası (protokol D5): aim_reset()'ten sonraki ilk örnekte bilek nereye bakıyorsa
 * orası AIM,0,0 olur. RUN moduna her girişte aim_reset() çağrılır.
 *   - yaw   : reset sonrası ilk örnek.
 *   - pitch : reset sonrası ilk GEÇERLİ örnek (||a| - 1 g| <= PD_AIM_ACC_GATE_MG ve doymamış,
 *             donuk değil). Hareketli elin ivme açısı sıfır noktası olmaz. O zamana kadar
 *             pitch çıktısı 0'dır ve jiroskop pitch'e toplanmaz.
 *
 * Dondurma ("yavaş hareket nişan alır, hızlı hareket büyü yapar", varsayılan HOLD modu):
 *   Dondurma sebebi: hareket penceresi açık (detector_wants_freeze()), |wx|+|wy|+|wz| >
 *   PD_AIM_FREEZE_W ya da doymuş örnek.
 *   - Donunca çıktı, PD_AIM_LOOKBACK_TICKS örnek önceki nişana sabitlenir: hareket eşiği
 *     geçmeden birkaç örnek önce başlamıştı, o örnekler nişanı zaten kaydırmış olabilir.
 *   - Donukken jiroskop toplanmaz (silkme ±500 °/s'de doyabilir, açı kaybolur).
 *   - PD_AIM_CALM_TICKS örnek art arda sakin kalınca çözülür; iç durum donma anındaki
 *     değere döner. Varsayım: büyü hareketi bileği yaklaşık başladığı yöne geri getirir.
 *
 * Kesme modu (aim_set_free(true), docs/protocol.md Sürüm 4 AIMMODE,FREE):
 *   - Hız eşiği, window_open ve saturated nişanı dondurmaz; doymuş örnek de normal toplanır.
 *   - Mod değiştiğinde nişan donuksa hemen çözülür (normal çözülme ile aynı yol).
 *   - aim_reset() bu ayarı değiştirmez (kalibrasyon sonrası RUN'a dönüşte mod korunur);
 *     açılış değeri HOLD (false).
 *
 * Kullanım (sampling_task, RUN modunda her tick):
 *     gravity_update(&sample, detector_wants_freeze(), &motion);
 *     aim_update(&sample, detector_wants_freeze(), &aim);
 *     if (detector_update(&motion, sample.saturated, now, &result)) { ... }
 *     her PD_AIM_PERIOD_TICKS'te: line_aim(aim.yaw, aim.pitch, ...)   // önce AIM, sonra EVT
 *
 * Durum modül içinde static tutulur; testler arasında aim_reset() çağrılır.
 */
#ifndef AIM_TRACKER_H
#define AIM_TRACKER_H

#include <stdbool.h>
#include <stdint.h>

#include "pd_types.h"

typedef struct {
    int16_t yaw;   /* 0.1°, [PD_AIM_YAW_MIN_DDEG, PD_AIM_YAW_MAX_DDEG], + = sağa */
    int16_t pitch; /* 0.1°, [PD_AIM_PITCH_MIN_DDEG, PD_AIM_PITCH_MAX_DDEG], + = yukarı */
    bool frozen;   /* bu örnekte nişan donuk (büyü hareketi sürüyor) */
} aim_t;

/* Sıfır noktasını unutur. Sonraki ilk örnek yaw'ın, ilk geçerli örnek pitch'in yeni sıfır
 * noktası olur (RUN'a girişte çağrılır). Kesme modu ayarını (aim_set_free) DEĞİŞTİRMEZ. */
void aim_reset(void);

/* Nişan dondurma modunu ayarlar: true = FREE (kesme modu, dondurma kapalı), false = HOLD
 * (varsayılan). Mod değiştiğinde nişan donuksa hemen çözülür. */
void aim_set_free(bool free);

/* Etkin mod: true = FREE, false = HOLD. */
bool aim_is_free(void);

/* Bir örnek işler (5 ms). window_open: detector_wants_freeze() */
void aim_update(const imu_sample_t *s, bool window_open, aim_t *out);

/* İvmeden mutlak eğim açısı: atan2(y, x), x >= 0 için, 0.1°, [-900, 900].
 * Tamsayı yaklaşımı, hata < 0.3°. Testlerde ve analizde de kullanılır. */
int32_t aim_atan2_ddeg(int32_t y, int32_t x);

#endif /* AIM_TRACKER_H */
