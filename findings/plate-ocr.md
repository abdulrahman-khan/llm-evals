# Licence plate OCR

Five engines, the same 84 plate crops. August 2026.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../charts/plate-ocr-dark.svg">
  <img src="../charts/plate-ocr-light.svg" alt="Exact reads and median time for five OCR engines">
</picture>

## What I found

| Engine | Returned text | Exactly right | Median time |
|---|---|---|---|
| FastPlateOCR | 84 | 74 | 1.6 ms |
| FastALPR | 73 | 67 | 14.9 ms |
| PaddleOCR | 75 | 25 | 72.6 ms |
| RapidOCR | 77 | 18 | 160.9 ms |
| EasyOCR | 81 | 3 | 56.9 ms |

- FastPlateOCR won on accuracy and speed, and it read every crop.
- FastALPR is right 92% of the time when it answers, but it skipped 11 plates.
- The general engines add characters that are not in the plate number. PaddleOCR returned 10 strings too long to be a plate.
- Confidence means little. PaddleOCR averaged 0.97 while getting two thirds of its reads wrong.

## Watch out for

- 84 crops from one set.
- The percentages in the chart are out of all 84, so a skipped plate counts as wrong.

The plate images and readings are private.
