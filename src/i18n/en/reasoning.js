// The names and explanations of the reasonings of the human solver (src/solver/techniques/names.js).
export default {
  "Filtro d'indizio": "Clue filter",
  "Un indizio che parla solo di questo personaggio esclude le celle in cui non può stare; se lo mette in una riga o in una colonna, o da solo in una stanza, quelle celle sono escluse anche per tutti gli altri.":
    "A clue about this character alone rules out the cells where they cannot be; if it puts them in a row or a column, or alone in a room, those cells are ruled out for everybody else too.",
  "Riga e colonna occupate": "Row and column taken",
  "Chi è già piazzato occupa la sua riga e la sua colonna: nessun altro può stare lì.":
    "Somebody already placed takes their row and column: nobody else can stand there.",
  "Unico candidato": "Only candidate",
  "Al personaggio resta una sola cella possibile: deve stare lì.": "The character has a single cell left: they must be there.",
  "Ruoli e pezzi": "Roles and pieces",
  "Gli indizi sui ruoli e su ciò che vedono i pezzi degli scacchi legano chi è a dove sta: un ruolo è escluso se in nessuna delle caselle possibili di quella persona gli indizi possono essere veri, una casella è esclusa se nessun ruolo possibile ci sta bene, e i numeri dichiarati (tre cavalli) fanno il resto.":
    "The clues about roles and about what the chess pieces see tie who somebody is to where they stand: a role is ruled out if in none of that person's possible cells the clues can hold, a cell is ruled out if no role they can still have fits it, and the declared numbers (three knights) do the rest.",
  "«Anna non è un cavallo» e ognuno ha un ruolo: Anna è un alfiere. «Anna vede esattamente 3 persone»: le caselle da cui un alfiere non potrebbe vederne tre sono escluse per lei.":
    "«Ann is not a knight» and everybody has a role: Ann is a bishop. «Ann sees exactly 3 people»: the cells from which a bishop could not see three people are ruled out for her.",
  "{name} non può essere: {roles}.": "{name} cannot be: {roles}.",
  "{name} non ha nessun ruolo.": "{name} has no role.",
  "{name} è: {role}.": "{name} is: {role}.",
  "Indizio con riferimento noto": "Clue with a known reference",
  "L'indizio nomina qualcuno già piazzato, quindi si sa esattamente dove cercare.":
    "The clue names somebody already placed, so it is known exactly where to look.",
  "Posti nella stanza": "Room for two",
  "La vittima deve dividere la stanza con un'altra persona: se nessun altro può arrivare in una stanza, la vittima non può stare lì.":
    "The victim must share a room with somebody else: if nobody else can reach a room, the victim cannot be there.",
  "Regola della vittima": "The victim rule",
  "La vittima divide la stanza con una sola persona: nessun terzo può entrare in quella stanza.":
    "The victim shares a room with exactly one person: no third person can enter that room.",
  "Conteggio nelle stanze": "Counting in rooms",
  "Gli indizi che contano le persone in una stanza, in una riga, in una colonna o intorno a un punto escludono le celle che li romperebbero.":
    "Clues that count people in a room, a row, a column or around a spot rule out the cells that would break them.",
  "Ultima cella della riga o della colonna": "Last cell of the row or column",
  "Ogni riga e ogni colonna ha una persona: se una riga (o una colonna) può essere raggiunta da un solo personaggio, quel personaggio sta lì.":
    "Every row and every column holds somebody: if only one character can still reach a row (or a column), that character is there.",
  "Gruppo di personaggi": "Group of characters",
  "Se alcuni personaggi hanno insieme esattamente tante celle possibili quanti sono, quelle celle sono loro: gli altri non possono usarle.":
    "If some characters together have exactly as many possible cells as there are of them, those cells are theirs: the others cannot use them.",
  "Indizio tra tre personaggi aperti": "Clue between three open characters",
  "Un indizio lega il personaggio a due altri non ancora piazzati: una cella è esclusa se i due non hanno nessuna coppia di celle che renda vero l'indizio.":
    "A clue ties the character to two others who are not placed yet: a cell is ruled out if the two have no pair of cells that makes the clue true.",
  "Le due alternative": "The two alternatives",
  "In un indizio «oppure», una cella è esclusa se non va bene in nessuna delle due alternative.":
    "In an «or» clue, a cell is ruled out if it fits neither of the two alternatives.",
  "Indizi sull'intera scena": "Clues about the whole scene",
  "Gli indizi sul numero di stanze vuote, sulle loro dimensioni o su chi ha una certa caratteristica escludono le celle che li romperebbero.":
    "Clues about how many rooms are empty, their sizes or who has a certain trait rule out the cells that would break them.",
  "Disposizioni complete": "Complete arrangements",
  "Con pochi personaggi ancora da piazzare si provano tutti i modi di sistemarli: una cella è esclusa se in nessuno di essi gli indizi «a tavolo finito» restano veri.":
    "With few characters left, every way of placing them is tried: a cell is ruled out if in none of them the «finished board» clues stay true.",
  "Ipotesi e contraddizione": "Hypothesis and contradiction",
  "Si prova una cella: se i ragionamenti precedenti portano a una contraddizione, quella cella è esclusa.":
    "A cell is tried: if the earlier reasonings lead to a contradiction, that cell is ruled out.",
  "Ipotesi dentro un'ipotesi": "Hypothesis inside a hypothesis",
  "Come l'ipotesi semplice, ma ne servono due una dentro l'altra.": "Like the simple hypothesis, but two are needed, one inside the other.",
  "Provare le possibilità": "Trying the possibilities",
  "Nessun ragionamento basta: la soluzione si trova provando le possibilità una per una.":
    "No reasoning is enough: the solution is found by trying the possibilities one by one.",
  "✓ Soluzione unica · Difficoltà stimata: {level} · il ragionamento più difficile: {technique}":
    "✓ Unique solution · Estimated difficulty: {level} · hardest reasoning: {technique}",
  "Come si risolve, ragionamento per ragionamento": "How it is solved, reasoning by reasoning",
  "{count}× · il primo al passo {first}": "{count}× · the first at step {first}",
  "Livello {level}: il ragionamento più difficile è «{technique}».": "Level {level}: the hardest reasoning is «{technique}».",
  "⚠ Non sono riuscito a ottenere un caso di livello {requested}: questo è di livello {level}. Rigenera per riprovare.":
    "⚠ I could not make a {requested} case: this one is {level}. Generate again to retry.",
  "⚠ Non sono riuscito a ottenere un caso di livello {requested}: questo è più difficile. Rigenera per riprovare.":
    "⚠ I could not make a {requested} case: this one is harder. Generate again to retry.",
  "Ragionamento:": "Reasoning:",
  "«Anna è in cucina» e la cucina ha solo due caselle libere: Anna può stare solo in quelle due.":
    "«Alice is in the kitchen» and the kitchen has only two free cells: Alice can only be in those two.",
  "Bruno è già nella riga 2 e nella colonna 3: nessun altro può stare in nessuna casella di quella riga o di quella colonna.":
    "Ben is already in row 2 and column 3: nobody else can stand in any cell of that row or that column.",
  "Dopo gli altri ragionamenti a Carla resta una sola casella in cui gli indizi sono veri: è lì.":
    "After the other reasonings Clara has a single cell where the clues are true: she is there.",
  "«Bruno è in diagonale rispetto ad Anna» e Anna è già piazzata: Bruno può stare solo nelle caselle in diagonale rispetto a lei, se sono libere.":
    "«Ben is diagonal to Alice» and Alice is already placed: Ben can only be in the cells diagonal to her, if they are free.",
  "La cantina ha una sola casella libera e nessun altro può arrivarci: la vittima non può stare in cantina, perché lì sarebbe sola.":
    "The cellar has a single free cell and nobody else can get there: the victim cannot be in the cellar, because she would be alone.",
  "Nella sala ci sono già la vittima e Anna: nessun altro può entrare nella sala, perché la vittima ha una sola compagna.":
    "The victim and Alice are already in the hall: nobody else can enter the hall, because the victim has only one companion.",
  "«Nessuno è in biblioteca»: tutte le caselle della biblioteca sono escluse per tutti. «Una sola persona è accanto al camino»: una seconda lì non può stare.":
    "«Nobody is in the library»: every cell of the library is ruled out for everybody. «Only one person is next to the fireplace»: a second one cannot be there.",
  "Ci sono sei personaggi su una griglia 6×6, quindi ogni riga ha una persona. Nella riga 4 solo Carla può ancora arrivare: Carla è nella riga 4.":
    "There are six characters on a 6×6 grid, so every row holds somebody. Only Clara can still reach row 4: Clara is in row 4.",
  "Anna e Bruno possono stare solo in due stesse caselle: quelle due caselle sono loro, e Carla non può usarle.":
    "Alice and Ben can only be in the same two cells: those two cells are theirs, and Clara cannot use them.",
  "«Anna è sulla stessa riga o colonna di Bruno o di Carla», e nessuno dei tre è piazzato: si guardano insieme le celle di Bruno e di Carla per vedere dove Anna può davvero stare.":
    "«Alice is on the same row or column as Ben or Clara», and none of the three is placed: the cells of Ben and Clara are looked at together to see where Alice can really be.",
  "«Anna è in cucina oppure nel salone»: una casella che non è né in cucina né nel salone è esclusa per Anna.":
    "«Alice is in the kitchen or in the hall»: a cell that is neither in the kitchen nor in the hall is ruled out for Alice.",
  "«Esattamente due stanze sono vuote»: una casella che riempirebbe una terza stanza vuota, rendendo le stanze vuote troppo poche, è esclusa.":
    "«Exactly two rooms are empty»: a cell that would fill a third empty room, leaving too few empty rooms, is ruled out.",
  "Restano da piazzare Carla e Dario. Provando le poche disposizioni possibili, «Carla è da sola con Dario» è vero solo con Carla in una certa casella: altrove sarebbe falso.":
    "Clara and David are left. Trying the few possible arrangements, «Clara is alone with David» is true only with Clara in a certain cell: elsewhere it would be false.",
  "Si prova a mettere Anna in una casella: da lì Bruno non ha più nessuna casella. È una contraddizione, quindi Anna non può stare lì.":
    "Alice is tried in a cell: from there Ben has no cell left. It is a contradiction, so Alice cannot be there.",
  "Si prova un'ipotesi e, dentro quell'ipotesi, un'altra: solo allora si arriva a una contraddizione, e la seconda ipotesi si rivela impossibile.":
    "A hypothesis is tried and, inside it, another: only then does a contradiction appear, and the second hypothesis turns out to be impossible.",
  "Quando nessun ragionamento basta, si provano le possibilità una per una fino a trovare l'unica che rispetta tutti gli indizi.":
    "When no reasoning is enough, the possibilities are tried one by one until the only one that respects every clue is found.",
  "I ragionamenti di base: ogni indizio si legge da solo, senza guardare dove sono gli altri.":
    "The basic reasonings: every clue is read on its own, without looking at where the others are.",
  "Servono più indizi insieme, oppure si guarda dove sono già gli altri e come sono fatte le stanze.":
    "Several clues are needed together, or one looks at where the others already are and how the rooms are shaped.",
  "Indizi che legano più personaggi ancora aperti, indizi «oppure» e indizi sull'intera scena.":
    "Clues that tie several open characters, «or» clues and clues about the whole scene.",
  "Nessuna deduzione diretta basta: si prova un'ipotesi e si guarda se porta a una contraddizione.":
    "No direct deduction is enough: a hypothesis is tried and one looks for a contradiction.",
  "Ragionamenti: {level}": "Reasonings: {level}",
  Esempio: "Example",
  "Qui {name} deve stare.": "{name} must be here.",
  "Qui {name} può ancora stare.": "{name} can still be here.",
  "Esclusa da questo ragionamento.": "Ruled out by this reasoning.",
  "Ciò a cui punta un indizio.": "What a clue points at.",
  "Le altre caselle erano già escluse, da un indizio o da chi è già collocato.":
    "The other cells were already ruled out, by a clue or by somebody already placed.",
  "Indizi usati:": "Clues used:",
  "Un esempio vero": "A real example",
  "Il ragionamento guarda anche: {names}.": "The reasoning also looks at: {names}.",
  "Torna all'inizio": "Back to the start",
  "Passo precedente": "Previous step",
  "Passo successivo": "Next step",
  "Vai alla fine": "Go to the end",
  Passo: "Step",
  "Passo {n} di {m}": "Step {n} of {m}",
  "Ragionamento successivo": "Next reasoning",
  "Piazzamento successivo": "Next placement",
  "▶ Riproduci": "▶ Play",
  "⏸ Pausa": "⏸ Pause",
  "Mostra le note di tutti": "Show everybody's notes",
  "Vai a questo passo nella griglia": "Go to this step on the board",
  "Prima di cominciare: ogni personaggio è una nota su ogni casella.": "Before starting: every character is a note on every cell.",
  "Si vedono solo le note del personaggio del passo: «Mostra le note di tutti» le mostra tutte.":
    "Only the notes of the character of the step are shown: «Show everybody's notes» shows them all.",
  "{name} sta nella casella evidenziata: si trova provando le possibilità.":
    "{name} is in the outlined cell: found by trying the possibilities.",
  "{name} deve stare nella casella evidenziata: è l'unica rimasta.": "{name} must be in the outlined cell: it is the only one left.",
  "{name}: {count} caselle in meno tra le sue note.": "{name}: {count} fewer cells among their notes.",
  "Indizio sulla scena che esclude celle": "Scene clue that rules out cells",
  "Un indizio come «è l'unica accanto a una rastrelliera» esclude da solo le celle in cui il personaggio non potrebbe mai soddisfarlo.":
    "A clue like «is the only one next to a rack» rules out, on its own, the cells where the character could never satisfy it.",
  "«Carla è l'unica persona accanto alla rastrelliera»: le caselle da cui non potrebbe mai esserlo (lontane da una rastrelliera) sono escluse per lei.":
    "«Clara is the only person next to the rack»: the cells where she could never be (away from a rack) are ruled out for her.",
  "Riga o colonna obbligata": "Forced row or column",
  "Se tutte le caselle possibili di un personaggio stanno nella stessa riga (o colonna), lui è in quella riga: gli altri non possono usarla.":
    "If all the possible cells of a character are in the same row (or column), they are in that row: the others cannot use it.",
  "Le caselle possibili di Anna sono tutte nella riga 2: Anna è in quella riga, e nessun altro può usare la riga 2.":
    "All of Alice's possible cells are in row 2: Alice is in that row, and nobody else can use row 2.",
  "Indizio con un altro personaggio aperto": "Clue with one other open character",
  "Un indizio lega il personaggio a un altro non ancora piazzato: una casella è esclusa se l'altro non ha nessuna casella che renda vero l'indizio.":
    "A clue ties the character to another who is not placed yet: a cell is ruled out if the other has no cell that makes the clue true.",
  "«Anna è 3 colonne a est di Bruno», e nessuno dei due è piazzato: Anna può stare solo dove Bruno ha una casella tre colonne a ovest.":
    "«Alice is 3 columns east of Ben», and neither is placed: Alice can only be where Ben has a cell three columns to the west.",
  "Righe o colonne di gruppo": "Rows or columns of a group",
  "Se più personaggi hanno caselle possibili in tante sole righe (o colonne) quanti sono, quelle righe sono loro: gli altri non possono usarle. Vale anche al contrario: se tante righe (o colonne) sono raggiungibili solo da altrettanti personaggi, quei personaggi stanno lì.":
    "If several characters have possible cells in only as many rows (or columns) as there are of them, those rows are theirs: the others cannot use them. It works the other way round too: if as many rows (or columns) as there are characters can be reached only by those characters, those characters are there.",
  "Anna e Bruno hanno caselle possibili solo nelle righe 2 e 3: quelle due righe sono loro, e Carla non può usarle.":
    "Alice and Ben have possible cells only in rows 2 and 3: those two rows are theirs, and Clara cannot use them.",
  "Caselle riservate": "Reserved cells",
  "Se tante caselle dove c'è sicuramente qualcuno quanti sono i personaggi che possono raggiungerle sono raggiungibili solo da loro, quei personaggi stanno lì: non possono stare altrove.":
    "If as many cells where somebody certainly is as there are characters who can reach them can be reached by those characters only, those characters are there: they cannot be anywhere else.",
  "In due caselle c'è sicuramente qualcuno, e solo Anna e Bruno possono ancora arrivarci: Anna e Bruno stanno in quelle due caselle, e le loro altre caselle sono escluse.":
    "Somebody is certainly in two cells, and only Alice and Ben can still reach them: Alice and Ben are in those two cells, and their other cells are ruled out.",
  "Conteggio su un gruppo di caselle": "Count over a group of cells",
  "«Esattamente N persone sono accanto a un tavolo (o in una stanza)»: si guardano i modi di mettere quelle persone, una per riga e per colonna. Una casella che non compare in nessun modo resta vuota; una che compare in tutti è occupata.":
    "«Exactly N people are next to a table (or in a room)»: the ways of placing those people, one per row and column, are looked at. A cell that appears in no way stays empty; one that appears in all of them is occupied.",
  "Qualcuno c'è": "Somebody is there",
  "«Una donna era su un giaciglio»: solo chi può davvero essere quella persona conta. Se può essere una sola, è lei; se la casella possibile è una sola, qualcuno è sicuramente lì.":
    "«A woman was on a pallet»: only who can really be that person counts. If only one can be, it is her; if there is only one possible cell, somebody is certainly there.",
  "Casella occupata da qualcuno": "Cell somebody occupies",
  "Se sai che qualcuno sta su una casella, anche senza sapere chi, nessun altro può stare nella sua riga o nella sua colonna; e se solo un personaggio può arrivarci, è lui.":
    "If you know somebody stands on a cell, even without knowing who, nobody else can be in its row or column; and if only one character can get there, it is them.",
  "«Esattamente due persone sono accanto al tavolo» e le caselle accanto al tavolo sono tre, di cui due nella stessa colonna: la terza è occupata sicuramente, e una delle altre due.":
    "«Exactly two people are next to the table» and there are three cells next to the table, two of them in the same column: the third is certainly occupied, and one of the other two.",
  "«Una donna era nella veranda»: solo Anna è una donna, quindi Anna è in una casella della veranda. Se la veranda ha una casella sola, qualcuno è sicuramente lì.":
    "«A woman was in the porch»: only Alice is a woman, so Alice is in a cell of the porch. If the porch has one cell only, somebody is certainly there.",
  "Qualcuno è sicuramente nella casella della riga 1, colonna 1: nessun altro può stare nel resto di quella riga e di quella colonna.":
    "Somebody is certainly in the cell of row 1, column 1: nobody else can be in the rest of that row and column.",
};
