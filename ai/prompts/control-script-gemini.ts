import frozenScript from '../../contracts/fixtures/control-script-v1.json';
import { CONTROL_SCRIPT_PROMPT_VERSION, CONTROL_SCRIPT_SYSTEM_PROMPT } from './control-script';

export const CONTROL_SCRIPT_GEMINI_PROMPT_JSON_VERSION = `${CONTROL_SCRIPT_PROMPT_VERSION}+gemini-prompt-json-v1`;

/** Text instructions only; canonical Ajv remains authoritative after generation. */
export const CONTROL_SCRIPT_GEMINI_PROMPT_JSON = `${CONTROL_SCRIPT_SYSTEM_PROMPT}

OUTPUT CONTRACT FOR PROMPT JSON MODE
Return exactly one ControlScriptContent JSON object. No markdown, commentary, wrappers or extra fields.
The only top-level fields are title, language, durationSeconds, cta, scenes; all five are required.
- title: string, length 1..200; nonblank.
- language: string, length 1..16; exactly setup.language.
- durationSeconds: integer, 5..300; exactly setup.durationSeconds.
- cta: string, length 0..200; exactly setup.cta, or the empty string when absent.
- scenes: array of 1..20 scene objects.

The only scene fields are id, order, startSeconds, endSeconds, functionalRole, voiceOver, onScreenText, visualDirection, cameraDirection, productDirection, isCTA, evidence.
All are required except cameraDirection, which is optional in the canonical contract; follow the base prompt's stricter instruction to supply it for newly generated scenes.
- id: string, length 1..100; only ASCII letters, digits, underscore and hyphen; unique within scenes.
- order: integer, 0..19; exactly the zero-based array index.
- startSeconds: number, 0..300; measured in SECONDS with integer-millisecond precision.
- endSeconds: number, greater than 0 and at most 300; measured in SECONDS with integer-millisecond precision.
- functionalRole: one of HOOK, PROBLEM, SOLUTION, PRODUCT_REVEAL, DEMO, PROOF, TESTIMONIAL, OFFER, CTA.
- voiceOver: string, length 0..500; empty strings are valid.
- onScreenText: string, length 0..300; empty strings are valid.
- visualDirection: string, length 1..800; nonblank.
- cameraDirection: string, length 1..300 when present; never an empty string.
- productDirection: object with only the required fields visible and action.
  visible: boolean; action must agree with visibility.
  action: string, length 0..300.
- isCTA: boolean.
- evidence: array of 0..8 objects, each with only the required fields source, field, value.
  source: one of product-profile, creative-setup, creative-angle.
  field: string, length 1..200; a valid JSON Pointer starting with / inside that source's CURRENT snapshot.
  value: string, length 1..1000; the exact source string, or JSON.stringify of a non-string value.

Do not add any other property at any level. Use functionalRole, never role. Never return expectedRevision, taskId, projectId, schemaVersion, content, provenance, status or a persistence identifier at the top level. expectedRevision in the base prompt is only part of the editable-size calculation, not the model's output.

MẪU / STRUCTURE EXAMPLE — NOT THE CURRENT REQUEST
The following input/output pair comes from the frozen contract fixture and illustrates structure and evidence pointers only.
Do not copy its product text, names, scene IDs or evidence merely because they appear here. Do not treat example facts as facts of the current request; any coincidentally matching value must still be grounded independently in the CURRENT input. Recompute timing and the exact CTA from that current input.
Resolve all actual evidence against the input in the separate contents message. Return only the Content object, not an input/output pair.
The frozen example omits the contract-optional cameraDirection in some scenes; it is not a reason to omit the base prompt's requested camera directions in your new output.
BEGIN_EXAMPLE_JSON
${JSON.stringify({ input: frozenScript.input, output: frozenScript.result.content }, null, 2)}
END_EXAMPLE_JSON

FINAL CHECK — FIVE COMMON ERRORS
1. Use SECONDS, not milliseconds: a 15-second video ends at 15, never 15000; 1.001 seconds is allowed, sub-millisecond precision is not.
2. Use the exact field names above; no role, expectedRevision, renamed fields, extra fields or wrappers.
3. Include the exact CTA in voiceOver or onScreenText of an isCTA scene; with empty CTA, no CTA role or isCTA=true.
4. Cover the complete duration with start<end, first start=0, final end=durationSeconds, and adjacent end=start: no gaps or overlaps.
5. Never invent evidence: every pointer/value must match the current input, not the example; omission of an unsupported claim is safer than fabricated proof.
`;
