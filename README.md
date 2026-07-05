# nots.ts - NoBuild, but TypeScript

`nots` stands for "no build system", adapted for the Node/TypeScript ecosystem. It's a single-file
utility library that lets `node:process`, `node:fs`, and `node:child_process` do the job that
Makefiles, CMakeLists, and shell scripts usually do.

This project is directly inspired by [tsoding's `nob.h`](https://github.com/tsoding/nob.h), which
applies the same idea to C. `nots.ts` is that idea ported to TypeScript.

## The NoBuild Idea

You should not need a separate build language, or five different build systems glued together with
shell scripts, to build a project. If you're already writing TypeScript, you already have a
capable scripting language sitting right there — file system access, process spawning, string
manipulation, all of it, via `node:*` modules. `nots.ts` wraps those modules into a small,
predictable API so you can write your build/setup/CI scripts in the same language as the rest of
your project, using `npx tsx` or `node` directly. No Make, no CMake, no shell, no PowerShell — just
Node and TypeScript.

## This is a Personal, Opinionated Project

`nots.ts` was built for one use case: replacing ad-hoc build scripts across my own projects with
something structured, in one language, with predictable behavior. It is not trying to be a general
-purpose process/fs abstraction library, and it does not aim to cover every edge case of the
underlying Node APIs — only the ones that come up when scripting builds, setup steps, and small
tools.

It's also still evolving. Some APIs mentioned in the TODO list below are stubbed out as inline
comments rather than fully implemented — they're the intended next steps, not vaporware.

## It's Likely Not What You Want If...

...you need a real build system: incremental builds, dependency graphs, parallel task scheduling,
package resolution, etc. `nots.ts` doesn't do any of that. It's closer to "shell scripting, but in
TypeScript, with less footgun potential" than it is to a build system in the CMake/Bazel sense.

## Advantages

- **One language.** Your project and its build scripts are both TypeScript. No context-switching
  between application code and Bash/Makefile syntax.
- **Predictable, boolean-first API.** Every fs/process operation returns `true`/`false` and logs
  the reason for failure, instead of throwing exceptions you have to remember to catch everywhere.
- **Structured internals, not a black box.** The library is split into independent modules (Log,
  Runtime, StringUtility, Filesystem, Cmd) built on a small internal toolkit (`Result`, `Optional`,
  `DeferredPromise`, `FreeListArray`). If you know what you're doing, you can read and modify
  `nots.ts` directly — nothing is hidden behind an opaque internal implementation you're expected
  to trust blindly.
- **Cross-platform**, in the same sense Node itself is — Linux, macOS, Windows, wherever Node runs.
- **Runs on tools you likely already have.** If you're in a JS/TS project, you already have Node
  installed. That's the only dependency.

## Disadvantages

- You need to be comfortable writing scripts, not configs. This is closer to "write your build
  logic" than "declare your build."
- It's most useful for JS/TS projects. It doesn't help you build C, Rust, Go, etc. projects unless
  you're just shelling out to those toolchains from TypeScript anyway (which is a legitimate use —
  `nots`'s Cmd module exists mostly for that).
- Not all planned functionality is implemented yet — see TODOs in the file header.

## How to Use

Copy `nots.ts` into your project and import what you need:

```ts
import { NOTS } from "./nots";

if (!NOTS.nots_runCmdSync({ commandName: "tsc", commandArgs: ["--noEmit"] })) {
    NOTS.nots_log(NOTS.LogLevel_E.LOG_LEVEL_ERROR, "Type check failed");
    process.exit(1);
}
```

Run it with `npx tsx build.ts` or compile it however you already build the rest of your project.

## What's Inside

- **Log** — leveled logging (info/warn/error) with a pluggable handler, min-level filtering, and a
  default ANSI-colored, line-wrapped console output split across stdout/stderr by severity.
- **Runtime** — `__FILE__`/`__LINE__`-style introspection and an unreachable-point abort helper, for
  the moments you'd reach for `assert(false)` in C.
- **StringUtility** — `StringView`, a bounds-checked, non-owning, mutable view over strings, for
  parsing/splitting without constant substring allocation.
- **Filesystem** — synchronous file and directory operations (create, copy, write, delete, recursive
  directory copy, filetype inspection), all boolean-returning and logged on failure.
- **Cmd** — synchronous and asynchronous subprocess execution, with configurable stdio redirection
  (files, fds, pipe, inherit, ignore), working-directory validation, cross-platform shell resolution
  for Windows shims, and batch wait-list management for groups of async commands.

## Roadmap

- Command chaining to emulate shell pipe (`|`) behavior — piping one process's stdout into another's
  stdin.
- Additional `StringView` operations: `compareView`, `compareString`, `startsWith`, `endsWith`,
  `find`, `rfind`.
- Additional Filesystem operations: reading entire files, deleting directories, renaming/moving
  files, existence checks.
- Per-process handles for async commands (kill/pid/duration), not just batch wait-all.
- See the TODO list at the top of `nots.ts` for the full, current list.

## NoBuild in Other Languages

The same idea shows up elsewhere, applied to different languages:

- C — [nob.h](https://github.com/tsoding/nob.h) (the original inspiration for this project)
- C++ — [nabs](https://github.com/zhiayang/nabs)
- Fortran — [fob.f90](https://codeberg.org/shascilowicz/fob.f90)
- ...

`nots.ts` is the TypeScript/Node entry in that list.

Feel free to contribute more.
