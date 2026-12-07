# Public OCR benchmark

Dataset: https://huggingface.co/datasets/hari31416/hindi-english-line-ocr

Configuration v4, test split, data_source real. The first three eligible rows in sampled windows produced the following row IDs: 700, 701, 702, 900, 901, 902, 1000, 1001, 1002, 1100, 1101, 1102, 1200, 1201, 1202.

The project benchmark ran locally with MORPH_OCR_LANGS=eng+hin. Error rates are per-line averages with NFC and whitespace normalization.

| Group | Lines | Character error rate | Word error rate |
| --- | ---: | ---: | ---: |
| Hindi | 12 | 13.61% | 36.67% |
| English | 3 | 0.00% | 0.00% |

This is a small sample of real line crops. It does not measure full-page layout recovery, mixed-script real scans, or translation quality. The mixed-language and rotated fixtures in the earlier checkpoint were synthetic. No external translator was given these benchmark images or reference transcriptions.
