# Ask MORPH conversation architecture

The authenticated Ask endpoint binds a conversation to its owner and selected source IDs. It saves up to forty turns per conversation, including answer text, source references, mode, language preference and timestamps. A browser session restores its current single-source conversation after refresh. The recent chats selector lists past conversations owned by the active account for the active source. Only the owner can retrieve a conversation, and source access is checked again.

The planner recognizes revisions, requests for earlier citations, global summaries, limited compound requests, comparisons, critical analysis and illustrative applications. General AI mode receives no document passages or prior document answers. Document mode prioritizes authorized evidence. Combined analysis prompts the model to label illustrative material. The UI shows the selected mode and the provider model or built-in evidence label.

The evidence stage selects either lexical or hybrid retrieval, prior cited chunks for revisions, or document-wide sampling. For short documents it passes all collected chunks into context selection. The local model still enforces its input limits. For longer documents, bounded section calls produce navigation notes. The final call uses the notes and selected original excerpts. Citations still refer to original chunks.

Responses are parsed, stripped of duplicate or title-only material, and checked for recognizable values and citation locations before being displayed. Citations refer to stored source chunks. English-to-Hindi chat can use the prepared local NLLB model. Language and value checks are heuristic. The stop control aborts the request and prevents the server from recording an unfinished answer.


Explicit claim verification calls the shared verifier. Supported artifact requests prepare the existing Transform settings and require the operator to click Generate drafts. The browser safely formats headings, bold and code with escaped text and exposes model, translation and provider labels.

Ask MORPH can now select a separate local model. Browser requests opt into an NDJSON stream that carries status, first-token timing, provisional structured response rows, and a validated final answer. Ordinary API clients still receive JSON. Editing or regenerating the last question creates an authorized conversation branch and keeps the original conversation available. Query translation uses the existing offline model where source and question scripts differ.
