# Changelog

## [2.9.1](https://github.com/zirkelc/ai-tool-set/compare/v2.9.0...v2.9.1) (2026-12-14)


### Bug Fixes

* accept predicate records with a string index signature in the record form ([#30](https://github.com/zirkelc/ai-tool-set/issues/30)) ([2c35cf3](https://github.com/zirkelc/ai-tool-set/commit/2c35cf3ece76df76e9a07d03a0e1a701fc6e472a))

## [2.9.0](https://github.com/zirkelc/ai-tool-set/compare/v2.8.1...v2.9.0) (2026-12-14)


### Features

* defer tools with defer() and deferWhen() for the AI SDK tool search ([#28](https://github.com/zirkelc/ai-tool-set/issues/28)) ([7590f9e](https://github.com/zirkelc/ai-tool-set/commit/7590f9ef7ae03124e53ac7cb3fc12c81b3227435))

## [2.8.1](https://github.com/zirkelc/ai-tool-set/compare/v2.8.0...v2.8.1) (2026-12-08)


### Documentation

* show the remaining search quota in the activation details example ([b5db959](https://github.com/zirkelc/ai-tool-set/commit/b5db95917ef3d2d8f7f6f4e5c512da667da300de))

## [2.8.0](https://github.com/zirkelc/ai-tool-set/compare/v2.7.0...v2.8.0) (2026-12-08)


### Features

* let an activation return details, typed per tool, and pass them to toolStatus ([714b1a4](https://github.com/zirkelc/ai-tool-set/commit/714b1a4dcfb78888665a976fd54efb95ecf97dc0))


### Documentation

* use a common badge row and link related packages in the README header ([ef4d2d3](https://github.com/zirkelc/ai-tool-set/commit/ef4d2d3a325dc4232789eaffcbb9355a38c1a6c8))

## [2.7.0](https://github.com/zirkelc/ai-tool-set/compare/v2.6.0...v2.7.0) (2026-11-04)


### Features

* let an activation predicate return { active, reason } ([960a24c](https://github.com/zirkelc/ai-tool-set/commit/960a24cfe3b76e0696d7d3cb406e81ca539300f0)), closes [#24](https://github.com/zirkelc/ai-tool-set/issues/24)

## [2.6.0](https://github.com/zirkelc/ai-tool-set/compare/v2.5.1...v2.6.0) (2026-11-03)


### Features

* add activation reasons, toolStatus and inactiveTools to inferTools() ([e976979](https://github.com/zirkelc/ai-tool-set/commit/e9769793b01053f12faccfb1fb8b66ea4c340321)), closes [#21](https://github.com/zirkelc/ai-tool-set/issues/21)

## [2.5.1](https://github.com/zirkelc/ai-tool-set/compare/v2.5.0...v2.5.1) (2026-10-24)


### Bug Fixes

* validate the tool name in choice() ([579fac3](https://github.com/zirkelc/ai-tool-set/commit/579fac3544a640664ce63b442743fc8fb97647d9))


### Documentation

* add Presets section to README ([0b4e6f2](https://github.com/zirkelc/ai-tool-set/commit/0b4e6f295b477dc3949e4b7128dae9bc32ab67f3))
* add upgrade notes for 2.5.0 to CHANGELOG ([7075ba7](https://github.com/zirkelc/ai-tool-set/commit/7075ba7edec8d3a042a6b0e855cba8521782acfd))

## [2.5.0](https://github.com/zirkelc/ai-tool-set/compare/v2.4.0...v2.5.0) (2026-10-24)


### Features

* track conditional tools and validate tool names ([616c16b](https://github.com/zirkelc/ai-tool-set/commit/616c16b21746e71e19de73104f1b42a94392dbd0))


### Documentation

* add byline, features section and badges to README ([7d920c6](https://github.com/zirkelc/ai-tool-set/commit/7d920c64fd65f9eee470def961e7f716b696c687))


### Upgrade notes

* `InferActiveTools` and `InferInactiveTools` now contain only tools with a static state. Tools from `activateWhen()` and `deactivateWhen()` are in the new `InferConditionalTools`. Before, `InferActiveTools` included `deactivateWhen()` tools and `InferInactiveTools` included `activateWhen()` tools. Code that depends on the old results can get type errors.
* An immutable clone of a mutable toolset (`.clone()`) now tracks all tools as conditional. Before, its type said that all tools were active.
* Methods that take tool names now throw an error for a name that is not in the `tools` record. TypeScript already rejected these names, so this changes only code that uses casts, JavaScript or dynamic names.

## [2.4.0](https://github.com/zirkelc/ai-tool-set/compare/v2.3.0...v2.4.0) (2026-10-21)


### Features

* export ResolvedToolSet, AnyToolSet and InferToolSetContext types ([#18](https://github.com/zirkelc/ai-tool-set/issues/18)) ([f05f345](https://github.com/zirkelc/ai-tool-set/commit/f05f345f8905dc5feff5afcaf9c3547d33e4c638))


### Documentation

* link AI SDK references in README ([8f66822](https://github.com/zirkelc/ai-tool-set/commit/8f668220c2a504442035c0701e10464b7b113261))

## [2.3.0](https://github.com/zirkelc/ai-tool-set/compare/v2.2.0...v2.3.0) (2026-07-06)


### Features

* add tool ordering with .order() ([64c1b2d](https://github.com/zirkelc/ai-tool-set/commit/64c1b2dd378b577927b87e010691d4f4ae6d03e4))

## [2.2.0](https://github.com/zirkelc/ai-tool-set/compare/v2.1.0...v2.2.0) (2026-07-01)


### Features

* add tool choice with .choice() ([1aee055](https://github.com/zirkelc/ai-tool-set/commit/1aee055799a9c84cfd19eaf613e021ae424746b1))

## [2.1.0](https://github.com/zirkelc/ai-tool-set/compare/v2.0.0...v2.1.0) (2026-06-29)


### Features

* add steps to predicate and approval input ([cb43bd7](https://github.com/zirkelc/ai-tool-set/commit/cb43bd7e7e5c25ab2a6e07eb7747979690283dea))


### Documentation

* clarify AI SDK v7 requirement for tool approval ([64648c7](https://github.com/zirkelc/ai-tool-set/commit/64648c75afa898b5549c9559eeb3b0d7e2148da7))
* **examples:** rewrite examples on ai-test-kit ([faa8330](https://github.com/zirkelc/ai-tool-set/commit/faa83300fa6d3be34ed6dc8c9d74b6d8fd487654))


### Continuous Integration

* revert v1 dist-tag routing on main ([0f74379](https://github.com/zirkelc/ai-tool-set/commit/0f7437928be8d2aa140c632ff2238dda16d29259))
* route v1 releases to the v1 npm dist-tag ([756a6e2](https://github.com/zirkelc/ai-tool-set/commit/756a6e2ff69a67a80eef9c81797cdd3ba63402f8))

## [2.0.0](https://github.com/zirkelc/ai-tool-set/compare/v1.2.3...v2.0.0) (2026-06-26)


### ⚠ BREAKING CHANGES

* requires AI SDK v7 (ai@^7) and renames the runtime context to toolSetContext.

### Features

* ship AI SDK v7 support with conditional tool approval ([544ddcd](https://github.com/zirkelc/ai-tool-set/commit/544ddcd4a126a7341ca9d743d55437c462b8deee))


### Code Refactoring

* drop ApprovalResolver/ApprovalEntry from public exports ([9e99a47](https://github.com/zirkelc/ai-tool-set/commit/9e99a47d64b0a56841eda4ff4e5b70ecd000e544))


### Documentation

* refresh logo and banner assets ([ece2094](https://github.com/zirkelc/ai-tool-set/commit/ece209439f6b22a7d120fc763bc7d18630823a2b))

## [1.2.3](https://github.com/zirkelc/ai-tool-set/compare/v1.2.2...v1.2.3) (2026-06-26)


### Miscellaneous Chores

* add FUNDING.yml sponsor button ([ed4dbdb](https://github.com/zirkelc/ai-tool-set/commit/ed4dbdb0ea359a1e6f38dc66f7c99e4bf13231e9))

## [1.2.2](https://github.com/zirkelc/ai-tool-set/compare/v1.2.1...v1.2.2) (2026-06-23)


### Tests

* drive tool execution end-to-end in integration tests ([10a4af0](https://github.com/zirkelc/ai-tool-set/commit/10a4af0d0488f30e0ff65bbcb479899eb762f8a6))


### Miscellaneous Chores

* upgrade ai-test-kit to 2.0.0-next.2 ([341bab2](https://github.com/zirkelc/ai-tool-set/commit/341bab20c5eedf5eef7e645c145ba0e8e23ff7c1))

## [1.2.1](https://github.com/zirkelc/ai-tool-set/compare/v1.2.0...v1.2.1) (2026-06-23)


### Documentation

* add logo and banner assets, drop README heading ([b3d233c](https://github.com/zirkelc/ai-tool-set/commit/b3d233cda2be2da3ada547bb2cd64daca34f46d8))
* ramp tool colors grey to accent green ([2105c5c](https://github.com/zirkelc/ai-tool-set/commit/2105c5c274081f59fa7707a2bf7e42ccf07ff95d))
* ramp tool colors grey-to-white left to right ([53db10a](https://github.com/zirkelc/ai-tool-set/commit/53db10a595aa092731bfbc83542617e484c4ba63))
* switch accent to green and add spacing below logo mark ([8683c83](https://github.com/zirkelc/ai-tool-set/commit/8683c83298fbcbb4a5ebe7fd80cc84fbdb25691a))
* use JetBrains Mono for banner tagline ([d3279e1](https://github.com/zirkelc/ai-tool-set/commit/d3279e1483a943efb7d778d0672d7c0620ca24a2))


### Tests

* rewrite tests with ai-test-kit helpers ([9a5552d](https://github.com/zirkelc/ai-tool-set/commit/9a5552d01194a53a9dd56a782c5d04414df50009))


### Continuous Integration

* add release-please flow with next prerelease line ([23e6196](https://github.com/zirkelc/ai-tool-set/commit/23e61967e7796543f0e1c5f629eb8418a098289f))


### Miscellaneous Chores

* apply oxfmt formatting ([6d056c0](https://github.com/zirkelc/ai-tool-set/commit/6d056c0002df2be8e7c984b370dad3ec1e96dbef))
* upgrade ai-test-kit to 1.2.0 ([a261ac9](https://github.com/zirkelc/ai-tool-set/commit/a261ac97e6ad142a9cced4303190d20ed3b2e42b))

## [1.2.0](https://github.com/zirkelc/ai-tool-set/compare/v1.1.0...v1.2.0) (2026-05-05)

### Features

- add InferAllTools type helper ([1f89ecb](https://github.com/zirkelc/ai-tool-set/commit/1f89ecb1d21818e3f19e94937b01e9f9efe3f93d))

## [1.1.0](https://github.com/zirkelc/ai-tool-set/compare/v1.0.0...v1.1.0) (2026-04-22)

### Features

- add ToolSet type helper for immutable or mutable instances ([c24d877](https://github.com/zirkelc/ai-tool-set/commit/c24d877fbb42737c89075fa8b785e2fd33e328c1))

### Bug Fixes

- widen AnyToolSet constraint for custom MESSAGE/CONTEXT ([b0f8cee](https://github.com/zirkelc/ai-tool-set/commit/b0f8cee55c0eb8409e026922f47f743faf98737b))
