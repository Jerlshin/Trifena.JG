/** Busy airports by the clock they keep. It is only used to fill in a time zone, which stays open to change. */
const table = `Europe/Berlin BER TXL SXF MUC FRA HAM DUS CGN STR HAJ LEJ DRS NUE BRE HHN FMO DTM PAD FKB FMM ERF
Europe/Lisbon LIS OPO FAO|Atlantic/Madeira FNC PXO|Atlantic/Azores PDL TER HOR
Europe/Madrid MAD BCN AGP PMI ALC SVQ VLC BIO IBZ MAH GRX SCQ|Atlantic/Canary TFS TFN LPA ACE FUE SPC
Europe/Paris CDG ORY NCE LYS MRS TLS BOD NTE BVA BSL MLH SXB BIA AJA|Europe/London LHR LGW STN LTN LCY MAN EDI GLA BHX BRS NCL LPL BFS
Europe/Dublin DUB SNN ORK|Europe/Amsterdam AMS EIN RTM|Europe/Brussels BRU CRL|Europe/Luxembourg LUX
Europe/Zurich ZRH GVA BRN|Europe/Vienna VIE SZG INN GRZ KLU LNZ|Europe/Rome FCO CIA MXP LIN BGY VCE TSF NAP BLQ PSA FLR CTA PMO CAG OLB BRI TRN VRN AHO SUF
Europe/Malta MLA|Europe/Athens ATH SKG HER RHO CFU CHQ JTR JMK KGS ZTH|Asia/Nicosia LCA PFO
Europe/Copenhagen CPH BLL AAL|Europe/Oslo OSL BGO TRD SVG TOS BOO|Europe/Stockholm ARN GOT NYO MMX LLA|Europe/Helsinki HEL RVN TMP
Atlantic/Reykjavik KEF RKV|Europe/Tallinn TLL|Europe/Riga RIX|Europe/Vilnius VNO KUN|Europe/Warsaw WAW KRK GDN WRO KTW POZ WMI
Europe/Prague PRG BRQ|Europe/Bratislava BTS|Europe/Budapest BUD|Europe/Ljubljana LJU|Europe/Zagreb ZAG SPU DBV ZAD PUY
Europe/Belgrade BEG|Europe/Sarajevo SJJ|Europe/Podgorica TGD TIV|Europe/Tirane TIA|Europe/Skopje SKP|Europe/Sofia SOF VAR BOJ
Europe/Bucharest OTP CLJ TSR|Europe/Istanbul IST SAW AYT ESB ADB DLM BJV|Europe/Moscow SVO DME VKO LED
Asia/Dubai DXB DWC AUH SHJ|Asia/Qatar DOH|Asia/Bahrain BAH|Asia/Kuwait KWI|Asia/Riyadh RUH JED DMM MED|Asia/Muscat MCT
Asia/Jerusalem TLV|Asia/Amman AMM|Asia/Beirut BEY|Asia/Tehran IKA|Asia/Tbilisi TBS|Asia/Yerevan EVN|Asia/Baku GYD
Asia/Kolkata DEL BOM BLR MAA HYD CCU COK TRV CCJ CNN GOI GOX AMD PNQ JAI LKO IXC IXM CJB ATQ|Asia/Colombo CMB|Asia/Kathmandu KTM
Asia/Dhaka DAC|Asia/Karachi KHI LHE ISB|Indian/Maldives MLE|Asia/Tashkent TAS|Asia/Almaty ALA
Asia/Bangkok BKK DMK HKT CNX KBV USM|Asia/Singapore SIN|Asia/Kuala_Lumpur KUL PEN LGK|Asia/Jakarta CGK SUB JOG YIA
Asia/Makassar DPS UPG LOP|Asia/Ho_Chi_Minh SGN HAN DAD CXR PQC|Asia/Phnom_Penh PNH SAI|Asia/Manila MNL CEB CRK
Asia/Hong_Kong HKG|Asia/Macau MFM|Asia/Taipei TPE TSA KHH|Asia/Shanghai PVG SHA PEK PKX CAN SZX CTU XIY HGH
Asia/Tokyo HND NRT KIX ITM NGO FUK CTS OKA|Asia/Seoul ICN GMP PUS CJU
Australia/Sydney SYD CBR|Australia/Melbourne MEL|Australia/Brisbane BNE OOL CNS|Australia/Perth PER|Australia/Adelaide ADL|Australia/Darwin DRW|Australia/Hobart HBA
Pacific/Auckland AKL CHC WLG ZQN|Pacific/Fiji NAN|Pacific/Honolulu HNL OGG KOA LIH|Pacific/Tahiti PPT|Pacific/Apia APW|Pacific/Guam GUM
America/New_York JFK EWR LGA BOS PHL IAD DCA BWI MIA FLL MCO TPA ATL CLT RDU PIT CLE BUF|America/Detroit DTW
America/Chicago ORD MDW DFW DAL IAH HOU AUS SAT MSP MSY STL MCI MKE BNA|America/Denver DEN SLC ABQ|America/Phoenix PHX TUS
America/Los_Angeles LAX SFO OAK SJC SAN SEA PDX LAS SMF BUR SNA|America/Anchorage ANC FAI
America/Toronto YYZ YTZ YUL YOW YQB|America/Vancouver YVR YYJ|America/Edmonton YYC YEG|America/Winnipeg YWG|America/Halifax YHZ
America/Mexico_City MEX GDL|America/Cancun CUN|America/Tijuana TIJ|America/Havana HAV|America/Santo_Domingo PUJ SDQ|America/Puerto_Rico SJU
America/Costa_Rica SJO LIR|America/Panama PTY|America/Bogota BOG MDE CTG|America/Guayaquil UIO GYE|America/Lima LIM CUZ|America/La_Paz LPB
America/Santiago SCL|America/Argentina/Buenos_Aires EZE AEP|America/Montevideo MVD|America/Sao_Paulo GRU CGH GIG SDU BSB CNF FLN|America/Bahia SSA|America/Fortaleza FOR
Africa/Cairo CAI HRG SSH RMF LXR|Africa/Casablanca CMN RAK AGA FEZ TNG|Africa/Tunis TUN DJE NBE|Africa/Algiers ALG
Africa/Johannesburg JNB CPT DUR|Africa/Nairobi NBO MBA|Africa/Addis_Ababa ADD|Africa/Dar_es_Salaam DAR ZNZ JRO|Africa/Kigali KGL|Africa/Kampala EBB
Africa/Lagos LOS ABV|Africa/Accra ACC|Africa/Dakar DSS|Atlantic/Cape_Verde SID RAI BVC|Africa/Windhoek WDH
Indian/Mauritius MRU|Indian/Mahe SEZ|Indian/Reunion RUN`;
const clocks = new Map(
  table.split(/[|\n]/).flatMap((entry) => {
    const [zone = '', ...codes] = entry.split(' ');
    return codes.map((code) => [code, zone] as const);
  }),
);
/** The clock at an airport, or nothing for one that is not in the table. */
export const airportZone = (code: string) => clocks.get(code);
