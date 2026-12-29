# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](http://keepachangelog.com/en/1.0.0/)
and this project adheres to [Semantic Versioning](http://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.0.0] - 2026-12-30

First release. A rewrite of the `bigtimer` node (node-red-contrib-bigtimer 2.8.6, plus `weekdays_override` and the OFF on `stop`/`quiet`): the node type is `bigtimer-alt`, it saves the same fields, accepts the same commands and has the same three outputs, so an existing node keeps working when its type is changed.

### Added

- `schedule` command: on time, off time and weekdays in one message, `{ command: "schedule", on: "6:50", off: "7:10", days: ["mon", "wed", "fri"] }`. A value that is not valid rejects the whole command
- Editor in four tabs (Schedule, Days, Output, Options), on and off times to the minute, special days as lists that grow with "add"
- Help with every input, output field and command
- English and Italian for the editor, the help and the error messages
- Five example flows
- `tools/migrate-flows.js`, which switches the nodes of a flows file between `bigtimer` and `bigtimer-alt` (in the repository, not in the npm package)

### Changed

Differences from `bigtimer`:

- `on_override`, `off_override`, `on_offset_override`, `off_offset_override`, `weekdays_override` and `geo_override` that arrive together are applied as one change, 0.1 seconds after the last one
- A period that crosses midnight belongs to the day it starts on
- Sun and moon times come from `suncalc` 2 and are worked out once a day: about one minute earlier than in `bigtimer`
- Minimum versions: Node-RED 3.0.0, Node.js 18

### Fixed

Defects of `bigtimer` that are not reproduced:

- A brief ON, followed at once by an OFF, when the override commands were sent one after the other
- No OFF at the end of a period that crosses midnight when the next day is not selected, and an ON at midnight after a day that is not selected
- No OFF when the day is removed while the period is active
- An override or timer command with a value that is not valid (`on_override abc`, a negative time, `timer -5`) switched the output on at the wrong time: it is now refused with an error and changes nothing
