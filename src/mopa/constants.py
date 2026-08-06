"""Physical constants and material properties for AISI 304/316/430 stainless.

Sources: Kromanis & Krizbergs (RTU ETR) AISI 304 table; Appl. Phys. A 124:302 (316L);
standard handbook values. All SI unless noted.
"""

# thermal / thermophysical (304; 316 and 430 close enough for this model)
RHO = 7850.0          # kg/m3
CP = 500.0            # J/(kg K)
KTH = 16.2            # W/(m K)
DIFF = KTH / (RHO * CP)   # thermal diffusivity ~4.13e-6 m2/s
T_AMB = 293.0         # K
T_MELT = 1700.0       # K
T_VAP = 2950.0        # K
L_MELT = 266e3        # J/kg
L_VAP = 6500e3        # J/kg

A_COLD = 0.40         # absorptivity of cold polished stainless at 1064 nm (standard value)

# Pilling-Bedworth ratios (oxide volume per metal volume consumed)
PB_CR2O3 = 2.07
PB_FE2O3 = 2.14
PB_FE3O4 = 2.10

# oxide kinetics defaults (Wagner/Arrhenius form, calibratable; see forward.Calib)
# B [m2/s] parabolic prefactor, T_A [K] activation temperature. B is an EFFECTIVE
# laser-regime constant (transient melt-assisted oxidation is ~orders faster than
# furnace Wagner kinetics); tuned so the manufacturer colour-card recipes land in
# the first-order interference band (H ~ 15-100 nm). Honest Layer-C semi-empirics.
B_DEFAULT = 1.7e-6
TA_DEFAULT = 22000.0

# heat model efficiency factors (calibratable)
ETA_HEAT_DEFAULT = 0.65   # residual-heat fraction for ns pulses (ps lit. 0.38; ns 0.6-0.9)

# optics
LAM_LASER_NM = 1064.0
