# Observed differences

## NPC_32 has a different initial frame count

On Windows, the initial count in Main.cs is 6 in vanilla 1.4.6.2 (27049944) and 3 in tModLoader 1.4.4.9+2026.10.3.1.
Compare both frame tables and the target NPC.cs selection logic before reusing a sheet.
The initial count alone does not establish which frames appear during play.
