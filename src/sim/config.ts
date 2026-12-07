/**
 * Konfigurasi terpusat untuk mesin simulasi antrean SAMSAT (perpanjangan STNK).
 * Semua parameter dapat diubah dari satu tempat ini.
 */

export const SIM_CONFIG = {
  /** Laju kedatangan per jam (warga/jam) untuk jam 08-09, 09-10, 10-11, 11-12, 12-13, 13-14, 14-15 */
  hourlyArrivalRates: [30, 36, 33, 24, 15, 20, 12] as readonly number[],

  /** Laju maksimum kandidat kedatangan untuk thinning (warga/jam) */
  maxArrivalRatePerHour: 36,

  /** Jam operasional dalam menit sejak pukul 08.00 (0 s.d. 420 menit = 08.00-15.00) */
  operatingHoursMinutes: 420,

  /** Rata-rata durasi layanan tahap 1, 2, 3 untuk berkas lengkap (menit) */
  stageMeanServiceMinutes: [2.5, 4.0, 2.0] as readonly number[],

  /** Koefisien variasi (CV) distribusi log-normal durasi layanan */
  serviceCV: 0.5,

  /** Proporsi warga dengan berkas tidak lengkap */
  incompleteDocProbability: 0.15,

  /** Rata-rata durasi tambahan log-normal tahap 1 jika berkas tidak lengkap (menit) */
  incompleteDocExtraMeanMinutes: 3.0,

  /** Jumlah loket baseline per tahap (c1, c2, c3) */
  baselineCounters: [2, 3, 2] as readonly [number, number, number],

  /** Rentang jumlah loket per tahap yang diperbolehkan untuk pengujian */
  minCountersPerStage: 1,
  maxCountersPerStage: 5,

  /** Rata-rata jumlah warga yang sudah menunggu di antrean tahap 1 pada pukul 08.00 (Poisson) */
  initialQueueMean: 8,

  /** Jumlah replikasi default */
  defaultReplications: 30,

  /** Ambang batas waktu tunggu total untuk metrik persentase SLA (menit) */
  waitTimeThresholdMinutes: 20,

  /** Interval pencatatan time series panjang antrean (menit) */
  timeSeriesIntervalMinutes: 1,

  /** Parameter skenario C (loket tambahan dinamis pada tahap bottleneck) */
  dynamicCounter: {
    openQueueThreshold: 8,
    closeQueueThreshold: 2,
    checkIntervalMinutes: 1,
    activeStartMinute: 0,
    activeEndMinute: 180,
  },

  /** Jendela jam puncak untuk perhitungan utilisasi puncak (08.00-11.00 = menit 0..180) */
  peakWindowMinutes: {
    start: 0,
    end: 180,
  },

  /** Kriteria kelulusan evaluasi performa SAMSAT */
  evaluationCriteria: {
    maxAvgWaitMinutes: 20,
    maxP90WaitMinutes: 35,
    minPeakUtilization: 0.7,
    maxPeakUtilization: 0.9,
  },

  /** Faktor pengali untuk skenario D dan E */
  scenarioFactors: {
    D_arrivalRateFactor: 0.8,
    E_serviceMeanFactor: 0.85,
  },
} as const;
