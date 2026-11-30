// config.js: where the page finds the survey reader (Phase 4, see lambda/ and terraform/aws/).
//
// url   the address "Read survey with AI" posts the survey image to. Leave it empty and the
//       button never appears; everything else on the page works without it.
// key   an API Gateway key. It is PUBLIC BY DESIGN and is not a secret: its only job is to
//       tie each request to a usage plan with a daily quota, which limits how many paid model
//       calls can be made in a day. Anyone can copy it, so one person could use up the day's
//       quota for everyone; the spend limit on the model provider's side is the firm ceiling. The model API key is a different thing. It lives only on
//       the server, in an encrypted parameter, and must never appear in this repository.
//
// checked  the address the page tells when a person accepts an AI tracing: which parts they
//       changed first (yes or no for each) and how far the furthest lot corner moved, in whole
//       feet. No image, coordinates or address. It needs no key. Leave it empty to send nothing.
//
// After a deploy, the values come from:
//   terraform -chdir=terraform/aws output -raw read_survey_url
//   terraform -chdir=terraform/aws output -raw page_key
//   terraform -chdir=terraform/aws output -raw tracing_checked_url
// An address offered as "Try an example" under the address box, for people who want to see
// the page work before typing their own. Any Anchorage Bowl address in a residential district
// works. This one is a house owned by Alaska Housing Finance Corporation (public housing),
// chosen so the example is not a private home: a plain rectangular lot on one street, one
// house whose map outline lines up with the lot, and room for both catalog plans.
// The earlier example, 132 E MANOR AVE (Municipality-owned), was dropped on 2026-11-30: on that
// block the building outlines sit about 35 degrees off the lots, so a neighbour's house was
// clipped into the lot at an angle. Check a new example with tests/live-check.mjs and the
// aerial photo before changing it. Leave it empty to hide the button.
export const EXAMPLE_ADDRESS="8700 MIDLAND PL";

export const SURVEY_READER={url:"https://61ifxlzls9.execute-api.us-west-2.amazonaws.com/prod/read-survey",checked:"https://61ifxlzls9.execute-api.us-west-2.amazonaws.com/prod/tracing-checked",key:"CzOCMnaDoEqvZ5z7nGwn5bOlhAeyZMt8sYwP79d4"};
