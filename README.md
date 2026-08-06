# MOPA Laser Hypothesizer

Predicts the optical effects (interference colors vs viewing angle, diffraction,
regime boundaries) of engraving average-content stainless steel with an OmTech
LYF-60W (60 W JPT M7-family MOPA fiber laser, 1064 nm), so you can anticipate
results without exhaustively marking test strips.

## Model (5 layers)

A energy bookkeeping (exact) -> B thermal (analytic, softened) -> C surface state
(oxide growth/phases/texture, semi-empirical, 6 calibratable constants) ->
D optics (transfer-matrix thin film + gratings, exact given C) -> E colorimetry
(CIE, exact). Honesty: uncalibrated absolute color ~ dE00 10-20 per the
literature; trends/ordering/angle behavior/regimes are the reliable part.
