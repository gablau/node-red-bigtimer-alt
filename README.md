# @gablau/bigtimer-alt

A timer node for Node-RED: switch-on and switch-off times, days of the week, months, special days, sunrise and sunset, manual commands.

[![npm version](https://img.shields.io/npm/v/@gablau/bigtimer-alt.svg)](https://www.npmjs.com/package/@gablau/bigtimer-alt)
[![Npm download](https://img.shields.io/npm/dm/@gablau/bigtimer-alt.svg)](https://www.npmjs.com/package/@gablau/bigtimer-alt)
[![GitHub stars](https://img.shields.io/github/stars/gablau/node-red-bigtimer-alt.svg)](https://github.com/gablau/node-red-bigtimer-alt/stargazers)
[![GitHub issues](https://img.shields.io/github/issues/gablau/node-red-bigtimer-alt.svg)](https://github.com/gablau/node-red-bigtimer-alt/issues)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/gablau/node-red-bigtimer-alt/blob/main/LICENSE)

[![NPM](https://nodei.co/npm/@gablau/bigtimer-alt.png?downloads=true&downloadRank=true&stars=true)](https://www.npmjs.com/package/@gablau/bigtimer-alt)

It is a rewrite of Peter Scargill's `bigtimer` node ([node-red-contrib-bigtimer](https://tech.scargill.net/big-timer/)), started from version `2.8.6-gablau.2` (2.8.6 + `weekdays_override` + OFF on `stop`/`quiet`). The node shows up as **Big Timer Alt** (type `bigtimer-alt`) and can be installed next to the original. It saves the same fields in `flows.json`, accepts the same commands and has the same three outputs: to move an existing node to the new one, change its type.

![The node in a flow: one input for commands, three outputs](docs/img/flow-basic.png)

## Installation

In the Node-RED editor open Menu → Manage palette → Install, search for `@gablau/bigtimer-alt` and press Install.

Or from the Node-RED user directory, usually `~/.node-red`:

```bash
npm install @gablau/bigtimer-alt
```

and then restart Node-RED.

The node appears in the palette as **Big Timer Alt**, under `advanced-input`. It needs Node-RED 3 or later and Node.js 18 or later; it is tested with Node-RED 3.0 on Node.js 18 and with Node-RED 3.1 and 5.0 on Node.js 24.

## Examples

Five example flows are in Import → Examples → `@gablau/bigtimer-alt`:

| Example | What it shows |
|---|---|
| 1 - Basic schedule | a fixed schedule and the three outputs |
| 2 - Manual commands | `on`, `off`, `toggle`, `manual`, `auto`, `stop`, `sync`, `timer`, `away` |
| 3 - Schedule from messages | times and days set by messages, with the single command and with the three overrides |
| 4 - Sunset to sunrise | sunset and sunrise with offsets, `geo_override` |
| 5 - Special days | working days with added and excluded dates |

Example 2, one inject node for each manual command:

![Example flow with the manual commands](docs/img/flow-commands.png)

Example 3, the schedule changed by messages:

![Example flow that sets times and days with messages](docs/img/flow-schedule.png)

## Configuration

The edit dialog has four tabs. The help in the sidebar of the editor describes every field.

| Schedule: on and off times, at a clock time or at a sun or moon event, with offsets | Days: weekdays, months and special days |
|---|---|
| ![The Schedule tab](docs/img/edit-schedule.png) | ![The Days tab](docs/img/edit-days.png) |
| **Output: topic, messages and texts** | **Options: suspend, timeout, place, clock shift** |
| ![The Output tab](docs/img/edit-output.png) | ![The Options tab](docs/img/edit-options.png) |

## Languages

The editor, the help and the error messages are in English and Italian. Node-RED uses the language of the browser for the editor and the one of the runtime (`lang` in `settings.js`) for the errors in the log; any other language gets English.

The status text under the node and the fields of the output messages are the same in every language, because flows can read them.

To add a language, copy `locales/en-US` to `locales/<code>` (for example `locales/de`) and translate the two files in it. `npm test` reports any entry that is missing.

## Outputs

| Output | When | Content |
|---|---|---|
| 1, command | at every change of state and after every command; every minute with "Repeat"; at startup with "Send the current state at startup" | `payload`: the ON or OFF message. An empty message is not sent. Also `topic`, `value` (0, 1, or 2 for the second period), `state` (`auto`, `on`, `off`) |
| 2, status | every minute | `payload` 1 or 0, `topic` `status`, `state` (`ON Auto`, `OFF Manual`...), `time` (time to the next change), `start`, `end`, sun and moon times in minutes from midnight, overrides in use |
| 3, text | at every change of state and after every command | `payload`: the ON or OFF text, for a log or for text to speech |

On a day with no schedule nothing is sent, unless the node is in `manual`.

## Commands

Send them as text in `msg.payload`, in upper or lower case. Except for `quiet` and `away`, every command also makes the node send its current state again.

### Switching by hand

| Command | Effect |
|---|---|
| `on` or `1` | switches on at once. It is temporary: it ends at the next change of the schedule or when the Timeout runs out |
| `off` or `0` | switches off at once, temporary in the same way |
| `toggle` | inverts the current state, temporary in the same way |
| `manual` | ignores the schedule and leaves the output as it is, until `auto` |
| `manual on`, `manual off` | like `manual`, but also sets the state. After a temporary `on`, `off` or `toggle` that is still active the state is not changed: send `auto` first |
| `auto` or `default` | goes back to the schedule. Cancels `on`, `off`, `manual`, `stop`, `quiet` and `timer`; the overrides of times and days stay |
| `stop` | switches off at once and stays off until `auto`. No more texts on output 3 |
| `quiet` | the schedule goes on, but with no texts on output 3 and no repeats, until `auto` |
| `sync` | sends the current state again and nothing else |

### Timed

| Command | Effect |
|---|---|
| `timer 30` | on for 30 seconds, then back to the schedule |
| `timer 10 m` | on for 10 minutes |
| `timer 0` | cancels the timer |
| `timeoff 30`, `timeoff 10 m` | off for 30 seconds or 10 minutes |
| `away 10`, `away 2 hrs`, `away 3 days` | while it lasts, the OFF message is sent in place of the ON message. See the note below |

### Changing the schedule

These last as long as Node-RED keeps running: after a restart or a deploy the node goes back to its configuration.

| Command | Effect |
|---|---|
| `on_override 6:50` | replaces the switch-on time of the first period. Also accepts minutes from midnight (`410`), `6 50` and `dawn`, `dusk`, `solarnoon`, `sunrise`, `sunset`, `night`, `nightend`, `moonrise`, `moonset` |
| `off_override 7:10` | the same for the switch-off time. Minutes can go above 59: `6:70` means 7:10, `23:70` means 00:10 |
| `on_override`, `off_override` | with no value: the configured time comes back |
| `on_offset_override 15`, `off_offset_override -10` | replaces the offset of the first period, in minutes. With no value the configured one comes back |
| `weekdays_override mon wed fri` | replaces the days of the week (`sun mon tue wed thu fri sat`) |
| `weekdays_override ` (with the trailing space) | no days: it never starts |
| `weekdays_override` (with no space) | the configured days come back |
| `geo_override 9.19 45.46` | longitude and latitude for the sun and moon times. With no values the configured ones come back |

Commands from this table that arrive together are applied as one change, 0.1 seconds after the last one.

A value that is not valid, such as `on_override abc`, a negative time or a `timer` with a negative length, is refused: the command changes nothing and an error appears in the debug sidebar.

### Everything in one message

```js
msg.payload = { command: "schedule", on: "6:50", off: "7:10", days: ["mon", "wed", "fri"] }
```

- `on` and `off` accept the same values as `on_override`.
- `days` is a list or a string (`"mon wed fri"`). An empty list means no days.
- A missing key leaves that setting unchanged; `null` removes the override and brings back the configured value.
- If a value is not valid the whole command is rejected, with an error in the debug sidebar.

### Quirks inherited from the original

- **`away` counts wrong:** `away 10` lasts about 5 minutes; with `hrs` or `days` it lasts about as many minutes as the number given (`away 2 hrs`: 2 minutes). It also sends nothing by itself: it only changes the message sent at the next change, or every minute with "Repeat".
- Every incoming message, even an unknown one, makes the node work out its state again, and counts as one minute for the Timeout and as one step for a running `timer`.
- With a Timeout of 1 minute the `on` and `off` commands are cancelled at once.
- The first check happens 2 seconds after startup and then every 60 seconds: the switch-on can come up to 59 seconds after the set time.
- `manual` without `on`/`off` freezes the state it finds, so when given inside an active period it leaves the output on.
- `manual on` and `manual off` do not change the state while a temporary `on`, `off` or `toggle` is active: `off` followed by `manual on` stays off.
- In the lists of days of the month, "last" means that the day falls in the same block of 7 days as the last day of the month (from the 29th, or from the 22nd in a 28-day February).

## What changes from bigtimer

| | bigtimer | bigtimer-alt |
|---|---|---|
| `on_override`, `off_override`, `weekdays_override` sent one after the other | each command is evaluated alone: with the new start and the old end an ON can go out, followed at once by an OFF | evaluated once: one message, no ON in between |
| Period that crosses midnight | the day of the current time counts: if the next day is excluded the OFF is not sent; if the day before was excluded it switches on anyway from midnight | the period belongs to the day it starts on |
| Day removed while the period is active | the OFF is not sent | the OFF is sent |
| Command with a value that is not valid, such as `on_override abc` | accepted: the start time is no longer a number and the output switches on at once, and again every midnight | refused with an error, nothing changes |
| Sun and moon times | `suncalc` 1, worked out every minute | `suncalc` 2, worked out once a day: about one minute earlier, at most 4 at the latitude of Milan |
| Setting times and days | three commands | also a single command |
| Editor | one page, times in steps of 15 minutes, 48 rows of special days | four tabs, times to the minute, special days in lists that grow with "add" |

Compared with 2.7.5, version 2.8.6 adds `away`, fixes excluded days 7 to 12 and changes some status texts and output 2. On output 1 with `auto`, `manual` and the three overrides the behaviour is the same.

## Data format

Special days stay in the fields of the original (`day1`..`day12`, `d1`..`d5`, `xday1`..`xday12`, `xd1`..`xd6`): the lists in the editor are only a different way to show them. A node saved by the new editor keeps working when moved back to the `bigtimer` type; a time that is not a multiple of 15 minutes works, but the original editor cannot show it.

The editor writes a field only if you changed it. Opening and closing a node saved by an old version adds only the fields it was missing (`comment`, `startoff2`, `randon1`...), empty.

## Moving a flow to the new node

```bash
node tools/migrate-flows.js flows.json                          # writes flows.bigtimer-alt.json
node tools/migrate-flows.js flows.json --only "Garden lights"   # only some nodes, by name or id
node tools/migrate-flows.js flows.bigtimer-alt.json --back      # back to bigtimer
```

The script works on a copy and changes only the `type` field. It reports the nodes with an empty OFF message.

The script and the tests below are in the repository, not in the npm package: that holds only the node, `lib/`, the translations, the icon and the examples (see `.npmignore`).

## Tests

```bash
npm install --no-package-lock
npm test
```

| | What it checks |
|---|---|
| `node test/sim.js [--show]` | scenarios of a timer whose schedule is set by messages, with a fake clock: behaviour kept, defects fixed, the `schedule` command |
| `node test/sim.js test/legacy/bigtimer-2.8.6-gablau.2.js` | the same scenarios on the original node: it fails where the behaviour was changed on purpose |
| `node --test test/core.test.js test/sun.test.js test/i18n.test.js` | the logic alone, with the date passed in by hand; the sun and moon times; the translations (same entries in every language, no key missing) |
| `node test/parity.js [scenarios] [seed]` | random scenarios on the original node and on the new one: outputs and status must be identical, instant by instant |

`parity.js` makes two comparisons per scenario. In the first the new node runs in `legacy` mode (`legacy: true` in the configuration, not available in the editor), which turns off the fixes and asks for the sun times the way the original does: it must match the original in every case. In the second it runs normally, on scenarios with all days active, fixed times and no override commands: the fixes must change nothing else.

The tests need no other package than `suncalc` 2. The original node was written for `suncalc` 1: in the tests it gets `suncalc` 2 through the adapter `test/suncalc-as-v1.js`, so the comparison is about the logic of the node, not about the two versions of the library.

### Node-RED scorecard

```bash
npx node-red-dev validate -p .
```

It checks the requirements of the [Flow Library](https://nodered.org/blog/2022/01/31/introducing-scorecard): licence, `repository`, scoped name, keywords, declared versions, unique node names, examples, dependencies.

## Structure

| File | Content |
|---|---|
| `lib/core.js` | `step(state, now, payload)`: all the logic, without Node-RED and without a clock |
| `lib/commands.js` | incoming commands |
| `lib/sun.js` | sun and moon times |
| `bigtimer-alt.js` | timers, input, outputs, grouping of the overrides |
| `bigtimer-alt.html` | editor |
| `locales/<language>/` | texts of the editor and error messages (`bigtimer-alt.json`), help (`bigtimer-alt.html`) |
| `examples/` | example flows |
| `docs/img/` | images of this page |
| `test/legacy/` | the original node, used as the reference by the tests |
| `test/suncalc-as-v1.js` | lets the original node, written for `suncalc` 1, run on `suncalc` 2 |

## Changelog

See the [changelog](CHANGELOG.md) for the details of each release.

## Security

See the [security policy](SECURITY.md) for how to report a vulnerability.

## Licence

MIT, like the original. © 2026 Gabriele Lauricella. Logic and commands derive from bigtimer, © Peter Scargill.
