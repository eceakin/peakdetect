#include "aim_tracker.h"

#include "app_config.h"
#include "gravity_filter.h" /* isqrt_u32 */

/*
 * İç birim: "q" = 0.1° / PD_SAMPLE_HZ. Jiroskop 0.1 dps ve her örnek 1/PD_SAMPLE_HZ s
 * sürdüğü için her örnekte w doğrudan q olarak eklenir: 1 s boyunca 30 °/s (w = 300)
 * -> 200 * 300 = 60 000 q = 300 (0.1°) = 30.0°.
 *
 * NOT: Negatif sayının >> ile kaydırılması gcc ve xtensa-gcc'de aritmetiktir;
 * test_gravity_filter.c::test_arithmetic_shift_of_negative bunu sabitler.
 */

#define Q_PER_DDEG PD_SAMPLE_HZ /* q, 0.1° başına */
#define YAW_TURN_DDEG (PD_AIM_YAW_MAX_DDEG - PD_AIM_YAW_MIN_DDEG + 1) /* 0.1°, tam tur (3600) */
#define YAW_MIN_Q ((int32_t)PD_AIM_YAW_MIN_DDEG * Q_PER_DDEG)
#define YAW_TURN_Q ((int32_t)YAW_TURN_DDEG * Q_PER_DDEG)
#define PITCH_MAX_Q ((int32_t)PD_AIM_PITCH_MAX_DDEG * Q_PER_DDEG)
#define HIST_LEN (PD_AIM_LOOKBACK_TICKS + 1) /* son LOOKBACK+1 örneğin iç durumu */

/*
 * atan yaklaşımı (Rajan ve ark., 2006): atan(r) ≈ (π/4)·r + 0.273·r·(1 - r), 0 <= r <= 1,
 * en büyük hata ~0.22°. r Q10 (1024 = 1.0). Matematik sabitleri; ayar değildir, bu yüzden
 * app_config.h'te değil burada durur.
 */
#define ATAN_Q10_ONE 1024
#define ATAN_LIN_DDEG 450  /* 0.1°, π/4 = 45.0° */
#define ATAN_CORR_DDEG 156 /* 0.1°, 0.273 rad = 15.64° */
#define RIGHT_ANGLE_DDEG 900 /* 0.1°, 90.0° */
#define MG_PER_G 1000

typedef struct {
    int32_t yaw_q;
    int32_t pitch_q;
} aim_state_t;

static aim_state_t s_cur;               /* iç durum (sensör yönüne göre, işaret çarpanı uygulanmış) */
static int32_t s_pitch_ref_q;           /* sıfır noktasındaki pitch */
static aim_state_t s_hist[HIST_LEN];    /* halka tampon: geriye bakış için */
static uint8_t s_hist_head;             /* bir sonraki yazılacak yer */
static uint8_t s_hist_count;            /* tampondaki geçerli örnek sayısı */
static aim_state_t s_held;              /* donma anındaki değer */
static bool s_frozen;
static uint16_t s_calm;                 /* donukken art arda sakin örnek sayısı */
static bool s_has_ref;                  /* yaw sıfır noktası alındı mı (reset sonrası ilk örnek) */
static bool s_has_pitch_ref;            /* pitch sıfır noktası alındı mı (ilk geçerli örnek) */
static bool s_free;                     /* true = FREE (kesme modu, dondurma kapalı); açılışta false (HOLD) */

static int32_t abs32(int32_t v)
{
    return v < 0 ? -v : v;
}

void aim_reset(void)
{
    s_cur.yaw_q = 0;
    s_cur.pitch_q = 0;
    s_pitch_ref_q = 0;
    s_hist_head = 0;
    s_hist_count = 0;
    s_held = s_cur;
    s_frozen = false;
    s_calm = 0;
    s_has_ref = false;
    s_has_pitch_ref = false;
}

/* atan(r), r Q10 [0, 1024] -> 0.1° [0, 450] */
static int32_t atan_q10_ddeg(int32_t r)
{
    const int32_t lin = ATAN_LIN_DDEG * r;                                     /* ≤ 460 800 */
    const int32_t corr = ATAN_CORR_DDEG * r * (ATAN_Q10_ONE - r) / ATAN_Q10_ONE; /* ≤ 39 936 */
    return (lin + corr) / ATAN_Q10_ONE;
}

int32_t aim_atan2_ddeg(int32_t y, int32_t x)
{
    if (x < 0) {
        x = -x; /* yalnızca x >= 0 tanımlı; yanlış kullanımda yine de aralık dışına çıkma */
    }
    const int32_t ay = abs32(y);
    if (ay == 0 && x == 0) {
        return 0;
    }
    int32_t deg;
    if (ay <= x) {
        deg = atan_q10_ddeg(ay * ATAN_Q10_ONE / x); /* ay ≤ x ≤ ~16 000: çarpım taşmaz */
    } else {
        deg = RIGHT_ANGLE_DDEG - atan_q10_ddeg(x * ATAN_Q10_ONE / ay);
    }
    return y < 0 ? -deg : deg;
}

/* İvmeden mutlak pitch, q. |a| 1 g'den çok uzaksa (el hızlanıyor) false. */
static bool pitch_from_accel(const imu_sample_t *s, int32_t *pitch_q)
{
    const int32_t ax = s->a[AX_X];
    const int32_t ay = s->a[AX_Y];
    const int32_t az = s->a[AX_Z];
    /* ±8 g'de her eksen ≤ ~8 200 mg: kareler toplamı < 2^31 */
    const uint32_t h2 = (uint32_t)(ay * ay) + (uint32_t)(az * az);
    const uint32_t mag2 = h2 + (uint32_t)(ax * ax);
    const uint32_t lo = (uint32_t)(MG_PER_G - PD_AIM_ACC_GATE_MG) * (MG_PER_G - PD_AIM_ACC_GATE_MG);
    const uint32_t hi = (uint32_t)(MG_PER_G + PD_AIM_ACC_GATE_MG) * (MG_PER_G + PD_AIM_ACC_GATE_MG);

    const int32_t ddeg = aim_atan2_ddeg(ax, (int32_t)isqrt_u32(h2));
    *pitch_q = PD_AIM_PITCH_SIGN * ddeg * Q_PER_DDEG;
    return mag2 >= lo && mag2 <= hi;
}

static int32_t clamp32(int32_t v, int32_t lo, int32_t hi)
{
    return v < lo ? lo : (v > hi ? hi : v);
}

static int32_t wrap_yaw_q(int32_t v)
{
    /* Bir örnekteki değişim tam turdan çok küçük: tek düzeltme yeter */
    if (v < YAW_MIN_Q) {
        v += YAW_TURN_Q;
    } else if (v >= YAW_MIN_Q + YAW_TURN_Q) {
        v -= YAW_TURN_Q;
    }
    return v;
}

static int32_t deadzone(int32_t w)
{
    return abs32(w) < PD_AIM_DEADZONE_W ? 0 : w;
}

static void hist_push(const aim_state_t *st)
{
    s_hist[s_hist_head] = *st;
    s_hist_head = (uint8_t)((s_hist_head + 1) % HIST_LEN);
    if (s_hist_count < HIST_LEN) {
        s_hist_count++;
    }
}

/* Tampondaki en eski örnek: PD_AIM_LOOKBACK_TICKS önceki (daha azı varsa ilk örnek) */
static aim_state_t hist_oldest(void)
{
    const uint8_t idx = (uint8_t)((s_hist_head + HIST_LEN - s_hist_count) % HIST_LEN);
    return s_hist[idx];
}

static void unfreeze(void)
{
    /* Çözül: hareket öncesi yöne dön, geçmişi bu noktadan yeniden başlat */
    s_frozen = false;
    s_calm = 0;
    s_cur = s_held;
    s_hist_count = 0;
    hist_push(&s_cur);
}

void aim_set_free(bool free)
{
    if (free != s_free && s_frozen) {
        unfreeze();
    }
    s_free = free;
}

bool aim_is_free(void)
{
    return s_free;
}

static void make_output(const aim_state_t *st, aim_t *out)
{
    /* q -> 0.1°; bölme sıfıra doğru keser, wrap sonrası değer aralıkta kalır */
    out->yaw = (int16_t)(st->yaw_q / Q_PER_DDEG);
    const int32_t rel = (st->pitch_q - s_pitch_ref_q) / Q_PER_DDEG;
    out->pitch = (int16_t)clamp32(rel, PD_AIM_PITCH_MIN_DDEG, PD_AIM_PITCH_MAX_DDEG);
    out->frozen = s_frozen;
}

void aim_update(const imu_sample_t *s, bool window_open, aim_t *out)
{
    int32_t acc_q = 0;
    const bool acc_ok = pitch_from_accel(s, &acc_q);

    /* Yaw sıfır noktası: reset sonrası ilk örnek. Pitch sıfır noktası aşağıda, ilk geçerli örnekte. */
    if (!s_has_ref) {
        s_cur.yaw_q = 0;
        s_has_ref = true;
    }

    const int32_t w_sum = abs32(s->w[AX_X]) + abs32(s->w[AX_Y]) + abs32(s->w[AX_Z]);
    const bool fast = !s_free && (window_open || s->saturated || (w_sum > PD_AIM_FREEZE_W));

    if (!s_frozen && fast) {
        s_frozen = true;
        s_calm = 0;
        s_held = (s_hist_count > 0) ? hist_oldest() : s_cur;
    }

    if (s_frozen) {
        s_calm = fast ? 0 : (uint16_t)(s_calm + 1);
        if (s_calm >= PD_AIM_CALM_TICKS) {
            unfreeze();
        }
        make_output(&s_held, out);
        return;
    }

    /* Jiroskop: yaw = -w_z, pitch = -w_y (sağ el kuralı, aim_tracker.h) */
    s_cur.yaw_q = wrap_yaw_q(s_cur.yaw_q - PD_AIM_YAW_SIGN * deadzone(s->w[AX_Z]));

    /*
     * Pitch sıfır noktası: reset sonrası ilk GEÇERLİ örnek (|a| kapı içinde, doymamış). Hareketli
     * el ivmesi yanlış bir mutlak açı verir; o açı referans olursa kalıcı kayma kalır (C1).
     * O zamana kadar pitch toplanmaz, çıktı 0 (pitch_q = ref = 0). Referans alınınca pitch
     * ivmeden başlar (geçiş süresi yok); geçmişteki referans öncesi örnekler de "göreli 0"
     * anlamına geldiği için yeni referansa taşınır (geriye bakış 0 tutsun).
     */
    if (!s_has_pitch_ref) {
        if (!acc_ok || s->saturated) {
            hist_push(&s_cur);
            make_output(&s_cur, out);
            return;
        }
        s_cur.pitch_q = acc_q;
        s_pitch_ref_q = acc_q;
        for (uint8_t i = 0; i < HIST_LEN; i++) {
            s_hist[i].pitch_q = acc_q;
        }
        s_has_pitch_ref = true;
    }

    s_cur.pitch_q -= PD_AIM_PITCH_SIGN * deadzone(s->w[AX_Y]);

    /* Tümleyen filtre: el hızlanmıyorsa ivmedeki mutlak açıya doğru çek */
    if (acc_ok) {
        s_cur.pitch_q += (acc_q - s_cur.pitch_q) >> PD_AIM_PITCH_SHIFT;
    }
    s_cur.pitch_q = clamp32(s_cur.pitch_q, -PITCH_MAX_Q, PITCH_MAX_Q);

    hist_push(&s_cur);
    make_output(&s_cur, out);
}
