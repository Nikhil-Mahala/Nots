/**
 **************************************************************************************************

 @file nots.ts
 This file is only served as utility file for other files used as scripts.
 Do not execute this file directly.

 **************************************************************************************************

 Conventions
 1. Types
    - All type defs except enums must be suffixed with "_T"
    - Enum types must be suffixed with "_E"
 2. Functions
    - All user exported functions must be prefixed with "nots_" (except NOTSInternal, they need not to have "nots_" prefix)
    - Helper functions that are not directly part of some API must be prefixed with "__helper_"
 3. Variables
    - Local variables must be prefixed with '_'
    - Global variables must be UPPER_CASED
 4. Class definitions
    - Private members must be suffixed with "_p"
    - Static  members must be UPPER_CASED. ("_p" suffix will convert to "_P" for private static members)
    - Structure of class definitions should be:
         1. constructor method
         2. public  getter(s) and setter(s)
         3. private getter(s) and setter(s)
         4. public         method(s)
         5. public  static method(s)
         6. private        method(s)
         7. private static method(s)
         8. public         member(s)
         9. private        member(s)
        10. public  static member(s)
        11. private static member(s)
 5. If an api requires you to do something like `NOTS.*` then its part of NOTS module.
    But, its not objected to be exported for user for e.g. You can have namespace like `NOTS::FSInternal`
    which is not exposed to user.
 6. If an api can be used throughout the project and does not require to do `NOTS.*` in it, then it can be
    safely placed inside namespace `NOTSInternal`

 **************************************************************************************************

 TODO(s) — targeted for post-1.0 minor releases
 - `Result<T,E>`: add `map<_T>(fn)` / `mapError<_E>(fn)` combinators
 - `FreeListArray<T>`: add `clear()`
 - `StringView`: add `compareView`, `compareString`, `startsWith`, `endsWith`, `find`, `rfind`
 - Use `NodeJS.ErrnoException` instead of `any` as error type for wrapped callbacks of node module
 - Filesystem: add `nots_deleteDirectory`, `nots_renameOrMoveFile`, `nots_fileExists`
 - Filesystem: implement symlink copy in `nots_copyDirectoryRecursively`
 - Filesystem: deduplicate Stats→Filetype_E resolution shared by `nots_getFiletype` / `nots_getFiletypeForFd`
 - Cmd: add `timeoutMS` option to `CmdRunOpt_T`
 - Cmd: expose per-process handle (kill/pid/durationMS) for async commands, not just batch `waitAll()`
 - ProcessInternal: `AsyncProcess` should expose captured `exitCode`/`signal`, requires extending the deferred-promise mechanism

 **************************************************************************************************

 Revision history
 Version 0.x        Iterative, undocumented development. Modules and APIs churned significantly
                    and revision notes from this period are not preserved as they no longer
                    reflect the current API surface or contracts.

 Version 1.0        First stable release.
                    Modules:
                      1. NOTSInternal   — internal-only primitives (Result, Optional, DeferredPromise,
                                          FreeListArray) used to build the rest of NOTS; not part of
                                          the public contract and may change without notice.
                      2. Log            — leveled logging with pluggable output handler, min-level
                                          filtering, ANSI-colored default handler with line wrapping,
                                          stdout/stderr split by severity.
                      3. Runtime        — `__FILE__`/`__LINE__` introspection helpers, unreachable-
                                          point abort utility.
                      4. StringUtility  — `StringView`, a bounds-checked, mutable, non-owning view
                                          over JS strings with C++ string_view-like ergonomics
                                          (sub-viewing, splitting, equality, swap).
                      5. Filesystem     — synchronous file/directory operations (create, copy, write,
                                          delete, recursive directory copy, filetype inspection) built
                                          on top of Result-wrapped Node fs syscalls.
                      6. Cmd            — synchronous and async subprocess execution with configurable
                                          stdio redirection (files/fds/pipe/inherit/ignore), working
                                          directory validation, cross-platform shell resolution, and
                                          batch wait-list management for concurrent async commands.

 **************************************************************************************************
 */

// Node dependencies
import { closeSync, fstatSync, mkdirSync, openSync, PathLike, readdirSync, readSync ,  rmSync,  Stats, statSync, writeSync } from "node:fs";
import process from "node:process";
import { constants as FSConstants }  from "node:fs";
import { fileURLToPath } from "node:url";
import { ChildProcess, spawn, SpawnOptions, spawnSync } from "node:child_process";
import path from "node:path";

// Internal API
namespace NOTSInternal {
    /**
     * @class `Result<T, E>`
     * Stores value (type `T`) and error (type `E`)
     *
     * Tip:
     * Use {@link Optional<T>} if explicit error handling is not required.
     */
    export class Result<T, E> {
        private constructor(private hasValue_p: boolean) {
        }

        isOk(): boolean {
            return this.hasValue_p;
        }

        isError(): boolean {
            return !this.hasValue_p;
        }

        /**
         * @throws If instance is not Ok, with generic message.
         */
        unwrap(): T {
            if (!this.isOk()) {
                throw Error("Called 'unwrap' on `Result<T, E>` instance that is not Ok");
            }
            return this.value_p;
        }

        unwrapOr(fallbackValue: T): T {
            return this.isOk() ? this.value_p : fallbackValue;
        }

        /**
         * @throws If instance is Ok, with generic message.
         */
        unwrapError(): E {
            if (this.isOk()) {
                throw Error("Called 'unwrapError' on `Result<T, E>` instance that is Ok");
            }
            return this.error_p;
        }

        static Ok<_T, _E>(value: _T): Result<_T, _E> {
            const _result = new Result<_T, _E>(true);
            _result.value_p = value;
            return _result;
        }

        static Err<_T, _E>(error: _E): Result<_T, _E> {
            const _result = new Result<_T, _E>(false);
            _result.error_p = error;
            return _result;
        }

        /**
         * @returns Result containing error only if callback invocation throws exception.
         */
        static wrappedCallbackResult<_T, _E>(callback: (...args: any[]) => any, ...callbackArgs: any[]): Result<_T, _E> {
            let _value: _T;
            try {
                _value = callback(...callbackArgs);
            } catch (error) {
                return Result.Err(error as _E);
            }
            return Result.Ok(_value);
        }

        /**
            map<_T>(fn: (v: T) => _T): Result<_T, E>
            mapError<_E>(fn: (e: E) => _E): Result<T, _E>
        */

        private value_p!: T;
        private error_p!: E;
    }

    export class Optional<T> {
        private constructor(private hasValue_p: boolean) {
        }

        isOk(): boolean {
            return this.hasValue_p;
        }

        /**
         * @throws If instance is not Ok, with generic message.
         */
        unwrap(): T {
            if (!this.isOk()) {
                throw Error("Called 'unwrap' on `Optional<T>` instance that is not Ok");
            }
            return this.value_p;
        }

        unwrapOr(fallbackValue: T): T {
            return this.isOk() ? this.value_p : fallbackValue;
        }

        static Ok<_T>(value: _T): Optional<_T> {
            const _result = new Optional<_T>(true);
            _result.value_p = value;
            return _result;
        }

        static None<_T>(): Optional<_T> {
            const _result = new Optional<_T>(false);
            return _result;
        }

        private value_p!: T;
    }

    export class DeferredPromise<T, E> {
        constructor() {
            this.promise_p = new Promise<T>((resolveCallback, rejectCallback) => {
                this.resolve_p = resolveCallback;
                this.reject_p  = rejectCallback ;
            });
        }

        isSettled(): boolean { return this.isSettled_p; }

        /**
         * @returns Underlying promise object created.
         */
        data(): Readonly<Promise<T>> { return this.promise_p; }

        /**
         * @throws If instance is settled, with generic message.
         */
        resolve(value: T | PromiseLike<T>): void {
            if (this.isSettled()) {
                throw Error("Called 'resolve' on `DeferredPromise<T, E>` instance that is settled");
            }
            this.resolve_p(value);
            this.isSettled_p = true;
        }

        /**
         * @throws If instance is settled, with generic message.
         */
        reject(reason: E): void {
            if (this.isSettled()) {
                throw Error("Called 'reject' on `DeferredPromise<T, E>` instance that is settled");
            }
            this.reject_p(reason);
            this.isSettled_p = true;
        }

        // converted helpers
        async getResult(): Promise<Result<T, E>> {
            try { 
                let _value = await this.promise_p;
                return Result.Ok<T, E>(_value);
            } catch (err) {
                return Result.Err<T, E>(err as E);
            }
        }

        async getOptional(): Promise<Optional<T>> {
            try { 
                let _value = await this.promise_p;
                return Optional.Ok<T>(_value);
            } catch (err) {
                return Optional.None<T>();
            }
        }

        private promise_p: Promise<T>;
        private resolve_p!: (value: T | PromiseLike<T>) => void;
        private reject_p !: (reason: E) => void;
        private isSettled_p: boolean = false;
    }

    export type FreeListHandler_T = bigint;

    export class FreeListArray<T> {
        constructor() {}

        /**
         * @returns Number of elements stored
         */
        size(): number {
            return this.elementCount_p;
        }

        insertElement(element: T): FreeListHandler_T {
            let _index!: number
            let _seed !: bigint;
            if (this.freeIndicesList_p.length === 0) { 
                this.elementList_p.push(element);
                this.occupiedList_p.push(true);
                this.seedList_p.push(1n);
                _index = this.elementList_p.length - 1;
                _seed = 1n;
            } else {
                _index = this.freeIndicesList_p.pop()!;
                this.elementList_p[_index] = element;
                this.occupiedList_p[_index] = true;
                this.seedList_p[_index]++;
                _seed = this.seedList_p[_index];
            }

            this.elementCount_p++;
            return (BigInt(_index) << 64n) | _seed;
        }

        getElement(identifier: FreeListHandler_T): Optional<T> {
            const _idxOpt = this.getIndex(identifier);
            if (!_idxOpt.isOk()) { return Optional.None(); }
            const _index = _idxOpt.unwrap();

            const _element = this.elementList_p[_index]!;
            return Optional.Ok(_element);
        }

        deleteElement(identifier: FreeListHandler_T): Optional<T> {
            const _idxOpt = this.getIndex(identifier);
            if (!_idxOpt.isOk()) { return Optional.None(); }
            const _index = _idxOpt.unwrap();

            const _element = this.elementList_p[_index]!;
            this.occupiedList_p[_index] = false;
            this.freeIndicesList_p.push(_index);
            this.elementCount_p--;
            return Optional.Ok(_element);
        }

        private getIndex(identifier: FreeListHandler_T): Optional<number> {
            const _uint64Max = 0xFFFFFFFFFFFFFFFFn;
            const _seed : bigint = identifier & _uint64Max;
            const _index: number = Number((identifier >> 64n) & _uint64Max);

            // ignored check: _index < 0
            // ignored check: Number.isInteger(_index)

            if (_index >= this.elementList_p.length) {
                return Optional.None();
            } else if (!this.occupiedList_p[_index] || this.seedList_p[_index]! !== _seed) {
                return Optional.None();
            }

            return Optional.Ok(_index);
        }

        forEach(callback: (element: T, identifier: FreeListHandler_T) => void): void {
            for (let i = 0; i < this.elementList_p.length; ++i) {
                if (!this.occupiedList_p[i]) { continue; }
                const _seed       = this.seedList_p[i]!;
                const _identifier = (BigInt(i) << 64n) | _seed;
                callback(this.elementList_p[i]!, _identifier);
            }
        }

        private elementCount_p   : number    = 0;
        private elementList_p    : T[]       = [];
        private freeIndicesList_p: number[]  = [];
        private occupiedList_p   : boolean[] = [];
        private seedList_p       : bigint[]  = [];
    }
}


/////////////////////////////
// Log Module
/////////////////////////////

export namespace NOTS {
    export enum LogLevel_E {
        LOG_LEVEL_INFO ,
        LOG_LEVEL_WARN ,
        LOG_LEVEL_ERROR,
    };

    /**
     * custom handlers replace formatting+destination entirely; `nots_log` does no filtering/routing itself.
     */
    export type LogHandler_T = (logLevel: LogLevel_E, logMessage: string) => void;
    export const defaultLogHandler : LogHandler_T = function (logLevel: LogLevel_E, logMessage: string): void {
        let _outputString = ``;
        let _ansiString   = ``;
        let _outBuffer    : NodeJS.WriteStream = process.stderr;
        switch (logLevel) {
            case LogLevel_E.LOG_LEVEL_WARN : _outputString += "[WARN]  "; _ansiString = `\x1b[33m`; break;
            case LogLevel_E.LOG_LEVEL_ERROR: _outputString += "[ERROR] "; _ansiString = `\x1b[31m`; break;
            case LogLevel_E.LOG_LEVEL_INFO :
            default                        : {
                _outputString += "[INFO]  ";
                _ansiString = `\x1b[36m`   ;
                _outBuffer = process.stdout;
            } break;
        }
        _outputString += (logMessage + '\n');
        const _colCount = process.stdout.columns ?? 0;
        const _indentString = ' '.repeat("[ERROR] ".length);
        if (_indentString.length >= _colCount) {
            _outBuffer.write(_outputString);
            return;
        }
        let _indentedOutput = ``;
        let _x = 0;
        let _y = 0;
        for (let i = 0; i < _outputString.length; ++i) {
            if (!_x && _y) {
                _indentedOutput += _indentString;
                _x += _indentString.length;
            }
            _indentedOutput += _outputString[i];
            _x++;
            if (_outputString[i] === '\n') {
                _x = 0; _y++;
            } else if (_x == _colCount) {
                _x = 0; _y++;
                _indentedOutput += '\n';
            }
        }
        _outBuffer.write(_ansiString + _indentedOutput + `\x1b[0m`);
    }
    let CURRENT_LOG_HANDLER: LogHandler_T = defaultLogHandler;
    let MIN_LOG_LEVEL      : LogLevel_E   = LogLevel_E.LOG_LEVEL_INFO;

    export function nots_setLogHandler (handler: LogHandler_T): void { CURRENT_LOG_HANDLER = handler; }
    export function nots_setMinLogLevel(minLevel: LogLevel_E): void { MIN_LOG_LEVEL = minLevel; }

    /**
     * @param logLevel If it does not contain valid `LogLevel_E` enum, then it fallbacks to `LOG_LEVEL_INFO`
     */
    export function nots_log(logLevel: LogLevel_E, message: string): void {
        if (logLevel < LogLevel_E.LOG_LEVEL_INFO && logLevel > LogLevel_E.LOG_LEVEL_ERROR) {
            logLevel = LogLevel_E.LOG_LEVEL_INFO;
        }

        if (logLevel < MIN_LOG_LEVEL) { return; }
        CURRENT_LOG_HANDLER(logLevel, message);
    }

/////////////////////////////
// Runtime Module
/////////////////////////////

    /**
     * Simply pass `import.meta` to `constructor`.
     *
     * API:
     * `__FILE__` getter returns current file path
     * `__LINE__` getter returns current line number on which its accessed. Returns 0 on failure.
     *
     * `__LINE__` reflects transpiled/source-mapped position depending on loader, not guaranteed original .ts line in all runtimes.
     *
     * Tip:
     * Create one instance per file and reuse it multiple times
     */
    export class CurrentFileInfo {
        constructor(fileMeta: ImportMeta) {
            this.filePath_p = fileURLToPath(fileMeta.url);
            const _lineAttributeObject = {
                get() {
                    const _obj = {} as any;
                    Error.captureStackTrace(_obj, _lineAttributeObject.get);
                    const _stackLine: string | undefined = _obj.stack?.split('\n')[1];
                    const _match = _stackLine?.match(/:(\d+):\d+\)?$/);
                    return _match ? parseInt(_match[1], 10) : 0;                
                }
            };
            Object.defineProperty(this, "__LINE__", _lineAttributeObject);
        }

        get __FILE__() {
            return this.filePath_p;
        }

        /**
         * Forward declared.
         * Tells current line number on which its accesssed. Its 0 in case of failure.
         */
        public  __LINE__!: number;
        private filePath_p: string;
    }

    export function nots_unReachablePointAbort(message: string, filePath: string, lineNumber: number): never {
        process.stderr.write(`Unreachable '${filePath}:${lineNumber}'[MESSAGE] \n${message}\n`);
        process.abort();
    }

/////////////////////////////
// StringUtility Module
/////////////////////////////

    /**
     * @note The implementation is strict.
     *       Exceptions are thrown to indicate failure instead of returning something like (ReturnValueType | undefined).
     *       Documentation is provided for functions that thows, along with when they throw.
     *
     * @note Use `StringView.createFromString(...)` for construction of `StringView` class object.
     */
    export class StringView {
        private constructor(private parentString_p: string, private offset_p: number, private length_p: number) { }

        get parentString() {
            return this.parentString_p;
        }

        get offset() {
            return this.offset_p;
        }

        get length() {
            return this.length_p;
        }

        // Accessors

        /**
         * @throws If `index` is out of bounds or `index` is not an unsigned integer
         * @returns Character at specified index.
         */
        at(index: number): string {
            if (index < 0 || index >= this.length || index != Math.floor(index)) {
                throw Error("'Index out of bounds' or 'Index is not an unsigned integer' index: " + index.toString());
            }
            return this.parentString.at(this.offset_p + index)!;
        }

        /**
         * @throws If instance is empty
         * @returns First character
         */
        front(): string {
            return this.at(0);
        }

        /**
         * @throws If instance is empty
         * @returns Last character
         */
        back(): string {
            return this.at(this.length_p - 1);
        }

        /**
         * @return Internal string value.
         */
        data(): string {
            // slice is better an substring. As substring might involve copying for larger strings.
            return this.parentString.slice(this.offset, this.offset + this.length);
        }

        // Capacity

        isEmpty(): boolean {
            return this.length === 0;
        }

        // Modifiers

        /**
         * Removes first `removeCount` characters
         * @throws If `removeCount` is more than length of string view.
         * @throws If removeCount is not an unsigned integer.
         */
        removePrefix(removeCount: number): void {
            if (removeCount < 0 || removeCount > this.length || removeCount !== Math.floor(removeCount)) {
                throw Error("'removeCount' is not valid removeCount: " + removeCount.toString());
            }
            this.offset_p += removeCount;
            this.length_p -= removeCount;
        }

        /**
         * Removes last `removeCount` characters
         * @throws If `removeCount` is more than length of string view.
         * @throws If removeCount is not an unsigned integer.
         */
        removeSuffix(removeCount: number): void {
            if (removeCount < 0 || removeCount > this.length || removeCount !== Math.floor(removeCount)) {
                throw Error("'removeCount' is not valid removeCount: " + removeCount.toString());
            }
            this.length_p -= removeCount;
        }

        swap(view: StringView): void {
            if (view === this) { return; }
            const _otherparentString_p = view.parentString_p;
            const _otherOffset_p       = view.offset_p;
            const _otherLength_p       = view.length_p;

            view.parentString_p = this.parentString_p;
            view.offset_p       = this.offset_p;
            view.length_p       = this.length_p;

            this.parentString_p = _otherparentString_p;
            this.offset_p       = _otherOffset_p;
            this.length_p       = _otherLength_p;
        }

        // operations

        copy(): StringView {
            return new StringView(this.parentString_p, this.offset_p, this.length_p);
        }

        /**
         * @note The length of generated view is auto clampped based on offset given and maxLength.
         *       For e.g. If a string view object has length = 10 and you provide offset = 9 and maxLength = 100,
         *       then generated string view will have length = 1 not 100.
         *
         * @note Valid offset fall in range 0 to `instance.length` (both included)
         *
         * @throws If offset is out of bounds or offset is not an unsigned integer.
         * @throws If maxLength is not an unsigned integer.
         */
        subView(offset: number, maxLength: number): StringView {
            const _length = this.validateOffsetAndLenParams(offset, maxLength);
            return new StringView(this.parentString_p, this.offset_p + offset, _length);
        }

        /**
         * @note The length of generated substring is auto clampped based on offset given and maxLength.
         *       For e.g. If a string view object has length = 10 and you provide offset = 9 and maxLength = 100,
         *       then generated substring will have length = 1 not 100.
         *
         * @note Valid offset fall in range 0 to `instance.length` (both included)
         *
         * @throws If offset is out of bounds or offset is not an unsigned integer.
         * @throws If maxLength is not an unsigned integer.
         */
        substring(offset: number, maxLength: number): string {
            const _length = this.validateOffsetAndLenParams(offset, maxLength);
            return this.parentString_p.substring(this.offset + offset, this.offset + offset + _length);
        }

        /**
         * Compares the string value stored. Not instances.
         */
        isEqualToView(view: StringView): boolean {
            if (view === this) { return true; }
            if (view.length !== this.length) { return false; }
            // for (let i = 0; i < this.length; ++i) {
            //     if (this.at(i) !== view.at(i)) { return false; }
            // }
            return this.data() === view.data();
        }

        /**
         * Compares the string value stored.
         */
        isEqualToString(str: string): boolean {
            if (str.length !== this.length) { return false; }
            // for (let i = 0; i < this.length; ++i) {
            //     if (this.at(i) !== str.at(i)) { return false; }
            // }
            return this.data() === str;
        }

        // Generic helpers

        /**
         * Generated string views share the same parent string as the instance.
         */
        splitByChar(isDelim: (char: string) => boolean, includeDelim?: boolean | undefined): StringView[] {
            const _tokens: StringView[] = [];
            for (let _i = 0; _i < this.length; ) {
                while (_i < this.length && isDelim(this.at(_i))) {
                    if (includeDelim) {
                        _tokens.push(new StringView(this.parentString, _i + this.offset, 1));
                    }
                    _i++;
                }
                let _begin = _i;
                let _length = 0;
                while (_i < this.length && !isDelim(this.at(_i))) {
                    _i++; _length++;
                }
                if (_length) {
                    _tokens.push(new StringView(this.parentString, _begin + this.offset, _length));
                }
            }
            return _tokens;
        }

        /**
         * Generated string view does not includes newline character
         * Generated string views share the same parent string as the instance.
         */
        splitByNewlines(): StringView[] {
            return this.splitByChar((_arg0: string) => { return _arg0 == '\n'});
        }

        /**
         * @throws If offset is out of bounds or offset is not an unsigned integer.
         * @throws If length is not an unsigned integer.
         * @returns clamped length
         */
        private validateOffsetAndLenParams(offset: number, maxLength: number): number {
            if (offset < 0 || offset > this.length || offset != Math.floor(offset)) {
                throw Error("Parameter 'offset' is not valid. offset: " + offset.toString());
            } else if (maxLength < 0 || maxLength != Math.floor(maxLength)) {
                throw Error("Parameter 'maxLength' is not valid. maxLength: " + maxLength.toString());
            }
            return Math.min(this.length - offset, maxLength);
        }

        // ---

        /**
         * @note The length of generated substring is auto clampped based on offset given and maxLength.
         *       For e.g. If a string object has length = 10 and you provide offset = 9 and maxLength = 100,
         *       then generated string view will have length = 1 not 100.
         *
         * @note Valid offset fall in range 0 to `baseString.length` (both included)
         * @param maxLength If not provided its auto set to baseString.length. If provided it must be unsigned integer.
         *
         * @throws If offset is out of bounds or offset is not an unsigned integer.
         * @throws If maxLength is not an unsigned integer.
         */
        static createFromString(baseString: string, offset: number, maxLength?: number) {
            let _maxLength = maxLength ?? baseString.length;
            if (offset < 0 || offset > baseString.length || offset != Math.floor(offset)) {
                throw Error("Parameter 'offset' is not valid. offset: " + offset.toString());
            } else if (_maxLength < 0 || _maxLength != Math.floor(_maxLength)) {
                throw Error("Parameter '_maxLength' is not valid. _maxLength: " + _maxLength.toString());
            }
            const _length = Math.min(baseString.length - offset, _maxLength);
            return new StringView(baseString, offset, _length);
        }

        // reserved for future rfind, find etc
        static readonly NO_POSITION = -1;
    };

/////////////////////////////
// Filesystem Module
/////////////////////////////

    export type Filepath_T  = PathLike;
    export type Fd_T = number;
    export type Filepaths_T = Array<string>;
    export type Filecontent_T = string | NodeJS.ArrayBufferView;
    export enum Filetype_E {
        FILE_TYPE_REGULAR  ,
        FILE_TYPE_DIRECTORY,
        FILE_TYPE_SYMLINK  ,
        FILE_TYPE_OTHER
    };

    export function nots_filepathToString(path: Filepath_T): string {
        if (path instanceof Buffer) {
            return (path as Buffer).toString("utf8");
        } else if (path instanceof URL) {
            return fileURLToPath(path as URL);
        }
        return (path as string);
    }

    /**
     * @return true if the directory exists
     */
    export function nots_makeDirectoryIfNotExists(path: Filepath_T, recursive?: boolean | undefined): boolean {
        const _result = NOTSInternal.Result.wrappedCallbackResult<string, any>(mkdirSync, path, {mode: 0o755, recursive: recursive});
        if (_result.isError()) {
            const _error = _result.unwrapError();
            if (_error.code !== "EEXIST") {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Cannot create directory '${nots_filepathToString(path)}': ${_error.message}`);
                return false;
            } else {
                nots_log(LogLevel_E.LOG_LEVEL_INFO, `Directory '${nots_filepathToString(path)}' already exists`);
                return true;
            }
        }
        nots_log(LogLevel_E.LOG_LEVEL_INFO, `Created directory '${nots_filepathToString(path)}'`);
        return true;
    }

    /**
     * @returns -1 On failure
     */
    export function nots_getFiletype(path: Filepath_T): Filetype_E {
        const _result = NOTSInternal.Result.wrappedCallbackResult<Stats, any>(statSync, path);
        if (_result.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not get file type of '${nots_filepathToString(path)}': ${_result.unwrapError().message}`);
            return -1 as Filetype_E;
        }
        const _stats = _result.unwrap();
        if (_stats.isFile())         { return Filetype_E.FILE_TYPE_REGULAR; }
        if (_stats.isDirectory())    { return Filetype_E.FILE_TYPE_DIRECTORY; }
        if (_stats.isSymbolicLink()) { return Filetype_E.FILE_TYPE_SYMLINK; }
        return Filetype_E.FILE_TYPE_OTHER;
    }

    /**
     * @returns -1 On failure
     */
    export function nots_getFiletypeForFd(fd: Fd_T): Filetype_E {
        const _result = NOTSInternal.Result.wrappedCallbackResult<Stats, any>(fstatSync, fd);
        if (_result.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not get file type for (fd) '${fd}': ${_result.unwrapError().message}`);
            return -1 as Filetype_E;
        }
        const _stats = _result.unwrap();
        if (_stats.isFile())         { return Filetype_E.FILE_TYPE_REGULAR; }
        if (_stats.isDirectory())    { return Filetype_E.FILE_TYPE_DIRECTORY; }
        if (_stats.isSymbolicLink()) { return Filetype_E.FILE_TYPE_SYMLINK; }
        return Filetype_E.FILE_TYPE_OTHER;
    }

    /**
     * Appends to `children`.
     * Tip - Clear the `children` array before use
     */
    export function nots_readEntireDirectory(path: Filepath_T, children: Filepaths_T): boolean {
        const _result = NOTSInternal.Result.wrappedCallbackResult<string[], any>(readdirSync, path);
        if (_result.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not read directory '${nots_filepathToString(path)}': ${_result.unwrapError().message}`);
            return false;
        }
        children.push(..._result.unwrap());
        return true;
    }

    export function nots_copyFile(sourcePath: Filepath_T, destPath: Filepath_T): boolean {
        nots_log(LogLevel_E.LOG_LEVEL_INFO, `Copying '${nots_filepathToString(sourcePath)}' -> '${nots_filepathToString(destPath)}'`);
        const _result_src_fd = NOTSInternal.Result.wrappedCallbackResult<number, any>(openSync, sourcePath, FSConstants.O_RDONLY);
        if (_result_src_fd.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not open file '${nots_filepathToString(sourcePath)}': ${_result_src_fd.unwrapError().message}`);
            return false;
        }
        const _src_fd = _result_src_fd.unwrap();

        const _result_src_stat = NOTSInternal.Result.wrappedCallbackResult<Stats, any>(fstatSync, _src_fd);
        if (_result_src_stat.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not get stats for file '${nots_filepathToString(sourcePath)}': '${_result_src_stat.unwrapError().message}'`);
            return false;
        }
        const _src_file_mode = _result_src_stat.unwrap().mode;

        const _result_dest_fd = NOTSInternal.Result.wrappedCallbackResult<number, any>(openSync, destPath, FSConstants.O_CREAT | FSConstants.O_TRUNC | FSConstants.O_WRONLY, _src_file_mode);
        if (_result_dest_fd.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not open/create file '${nots_filepathToString(destPath)}': ${_result_dest_fd.unwrapError().message}`);
            return false;
        }
        const _dest_fd = _result_dest_fd.unwrap();

        const _buffer = Buffer.alloc(32 * 1024); // 32kilo-byte chunk
        let _bytesWritten = 0;

        function __helper_defer(wasOperationSuccessful?: boolean | undefined) { 
            try { closeSync(_src_fd); } catch (errUnused) {} 
            try { closeSync(_dest_fd); } catch (errUnused) {} 
            if (wasOperationSuccessful) {
                nots_log(LogLevel_E.LOG_LEVEL_INFO, `Copied ${_bytesWritten} bytes`);
            }
        }

        while (true) {
            let _n = 0;
            try { _n = readSync(_src_fd, _buffer, 0, _buffer.length, null); }
            catch (error) {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not read from file '${nots_filepathToString(sourcePath)}': ${(error as any).message}`);
                __helper_defer();
                return false;
            }
            if (_n === 0) { break; }
            let _bytesToWrite = _n
            let _offset = 0;
            while (_bytesToWrite > 0) {
                let _m;
                try { _m = writeSync(_dest_fd, _buffer, _offset, _bytesToWrite, _bytesWritten) }
                catch (error) {
                    nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not write to file '${nots_filepathToString(destPath)}': ${(error as any).message}`);
                    __helper_defer();
                    return false;
                }
                _bytesToWrite -= _m;
                _offset       += _m;
                _bytesWritten += _m;
            }
        }
        __helper_defer(true);
        return true;
    }

    export function nots_copyDirectoryRecursively(sourcePath: Filepath_T, destPath: Filepath_T): boolean {
        let _sourceFiletype = nots_getFiletype(sourcePath);
        if (_sourceFiletype < 0) { return false; }
        switch (_sourceFiletype) {
            case Filetype_E.FILE_TYPE_DIRECTORY: {
                if (!nots_makeDirectoryIfNotExists(destPath)) { return false; }
                let _children: Filepaths_T = [];
                if (!nots_readEntireDirectory(sourcePath, _children)) { return false; }
                for (let i = 0; i < _children.length; ++i) {
                    // if (_children[i] === "." || _children[i] === "..") { continue; }
                    sourcePath = path.join(nots_filepathToString(sourcePath), _children[i]);
                    destPath = path.join(nots_filepathToString(destPath), _children[i]);
                    if (!nots_copyDirectoryRecursively(sourcePath, destPath)) { return false; }
                }
            } break;
            case Filetype_E.FILE_TYPE_REGULAR: {
                if (!nots_copyFile(sourcePath, destPath)) { return false; }
            } break;
            case Filetype_E.FILE_TYPE_SYMLINK: {
                nots_log(LogLevel_E.LOG_LEVEL_INFO, "TODO: Copying symlinks is not supported yet");
            } break;
            case Filetype_E.FILE_TYPE_OTHER: {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Unsupported type of file '${nots_filepathToString(sourcePath)}'`);
            } break;
            default: // TODO
                break;
        }
        return true;
    }

    /**
     * Truncates the existing file
     * Creates file it it does not exists
     */
    export function nots_writeEntireFile<T extends NodeJS.ArrayBufferView>(path: Filepath_T, content: T): boolean {
        const _result_fd = NOTSInternal.Result.wrappedCallbackResult<number, any>(openSync, path, FSConstants.O_WRONLY | FSConstants.O_CREAT | FSConstants.O_TRUNC);
        if (_result_fd.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not open file '${nots_filepathToString(path)}' for writing: ${_result_fd.unwrapError().message}`);
            return false;
        }
        const _fd = _result_fd.unwrap();
        function __helper_defer(): void { try { closeSync(_fd); } catch (errUnused) {} }
        let _bytesToWrite = content.byteLength;
        let _offset       = 0;
        while (_bytesToWrite > 0) {
            let _n = 0;
            try { _n = writeSync(_fd, content, _offset, _bytesToWrite); }
            catch (error) {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not write to file '${nots_filepathToString(path)}': ${(error as any).message}`);
                __helper_defer();
                return false;
            }
            _bytesToWrite -= _n;
            _offset       += _n
        }
        return true;
    }

    /**
     * Upon success:
     * Reads entire file into buf = `Buffer` and sets `opts.buffer` equal to buf
     *
     * Tip:
     * Provide empty object and check for `buffer` field in the object upon success (aka function returning true)
     */
    export function nots_readEntireFile(path: Filepath_T, out: {buffer?: Buffer | undefined}): boolean {
        let _src_fd_opt = FSInternal.getFdForRead(path);
        if (!_src_fd_opt.isOk()) { return false; }
        const _src_fd = _src_fd_opt.unwrap();
        const _chunks: Buffer[] = [];
        let _result = true;
        try {
            let _bytesRead: number;
            let _readBuffer = Buffer.alloc(1024 * 32);
            while ((_bytesRead = readSync(_src_fd, _readBuffer, 0, _readBuffer.length, null)) > 0) {
                _chunks.push(Buffer.from(_readBuffer.subarray(0, _bytesRead)));
            }
        } catch (error) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not read from file '${nots_filepathToString(path)}': ${(error as any).message}`);
            _result = false;
        } finally {
            FSInternal.closeFd(_src_fd);
        }
        if (_result) { out.buffer = Buffer.concat(_chunks); }
        return _result;
    }

    /**
     * Do not try to delete directory with this, as it cannot do that.
     */
    export function nots_deleteFile(path: Filepath_T): boolean {
        nots_log(LogLevel_E.LOG_LEVEL_INFO, `Deleting '${nots_filepathToString(path)}'`);
        const _result = NOTSInternal.Result.wrappedCallbackResult<void, any>(rmSync, path);
        if (_result.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not delete '${nots_filepathToString(path)}': ${_result.unwrapError().message}`);
            return false;
        }
        return true;
    }

    /**
     * nots_deleteDirectory ([recursive])
     * nots_renameOrMoveFile
     * nots_fileExists
     */

    // Internal api used for file system operations that need not to be exposed to user
    namespace FSInternal {
        export function getFdForRead(path: Filepath_T): NOTSInternal.Optional<Fd_T> {
            const _result = NOTSInternal.Result.wrappedCallbackResult<Fd_T, any>(openSync, path, FSConstants.O_RDONLY);
            if (_result.isError()) {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not open file '${nots_filepathToString(path)}' for reading: ${_result.unwrapError().message}`);
                return NOTSInternal.Optional.None();
            }
            return NOTSInternal.Optional.Ok(_result.unwrap());
        }

        export function getFdForWrite(path: Filepath_T): NOTSInternal.Optional<Fd_T> {
            const _openFlags = (
                FSConstants.O_WRONLY | FSConstants.O_CREAT | FSConstants.O_TRUNC);
                const _openMode = (
                FSConstants.S_IRUSR | FSConstants.S_IWUSR | FSConstants.S_IRGRP | FSConstants.S_IROTH);
                const _result = NOTSInternal.Result.wrappedCallbackResult<Fd_T, any>(openSync, path, _openFlags, _openMode);
                if (_result.isError()) {
                    nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not open file '${nots_filepathToString(path)}' for writing: ${_result.unwrapError().message}`);
                    return NOTSInternal.Optional.None();
                }
                return NOTSInternal.Optional.Ok(_result.unwrap());
        }

        export function closeFd(fd: Fd_T): void {
            try { closeSync(fd) } catch (errUnused) {} 
        }

        export function __helper_getFiletypeString(type: Filetype_E): string {
            switch (type) {
                case Filetype_E.FILE_TYPE_REGULAR  : return "(filetype = regular-file)"; 
                case Filetype_E.FILE_TYPE_DIRECTORY: return "(filetype = directory)"   ; 
                case Filetype_E.FILE_TYPE_SYMLINK  : return "(filetype = symlink)"     ; 
                case Filetype_E.FILE_TYPE_OTHER    : return "(filetype = other | unknown)";
                default: break;
            }
            return "(filetype = not-listed in 'Filetype_E')";
        }
    }

/////////////////////////////
// Cmd Module
/////////////////////////////

    export type Cmd_T = {
        commandName: string          ,
        commandArgs: readonly string[],
    };
    export type CmdRunOptStdioField_T = Filepath_T | Fd_T | "ignore" | "pipe" | "inherit" | undefined;
    export type CmdRunOpt_T = {
        cwd           ?: Filepath_T        | undefined,
        env           ?: NodeJS.ProcessEnv | undefined

        /**
         * Shell is required for Windows .cmd/.bat shim resolution
         */
        shell         ?: boolean | string | undefined

        /** Default to `"inherit"` if omitted or provided with fd = `0` */
        stdin         ?: CmdRunOptStdioField_T
        /** Default to `"inherit"` if omitted or provided with fd = `1` */
        stdout        ?: CmdRunOptStdioField_T
        /** Default to `"inherit"` if omitted or provided with fd = `2` */
        stderr        ?: CmdRunOptStdioField_T
    };

    export type AsyncCmdWaitList_T = {
        waitAll(): Promise<boolean>
    }

    export function nots_createAsyncCmdWaitList(): AsyncCmdWaitList_T {
        const _impl = new ProcessInternal.AsyncWaitList();
        return _impl;
    }

    /**
     * Some command may not run on windows platform, in that case try providing `runOptos.shell`
     */
    export function nots_runCmdSync(cmd: Cmd_T, runOpts?: CmdRunOpt_T | undefined): boolean {
        CmdInternal.logCmd(cmd);
        const [_spawnOptionsOpt, _toCloseFdList] = CmdInternal.tryPrepareSpawnOptions(runOpts ?? {});
        let _procResult = true;
        if (!_spawnOptionsOpt.isOk()) {
            _procResult = false;
        } else {
            _procResult = ProcessInternal.runSyncCommandProc(cmd.commandName, cmd.commandArgs, _spawnOptionsOpt.unwrap());
        }
        _toCloseFdList.forEach((fd) => { FSInternal.closeFd(fd); });
        return _procResult;
    }

    /**
     * Instances of {@link AsyncCmdWaitList_T} must be created using `nots_createAsyncCmdWaitList()`.
     * Constructing compatible objects manually or using type assertions
     * results in undefined behavior.
     *
     * Some command may not run on windows platform, in that case try providing `runOptos.shell`
     */
    export function nots_runCmdAsync(cmd: Cmd_T, waitList: AsyncCmdWaitList_T, runOpts?: CmdRunOpt_T | undefined): boolean {
        CmdInternal.logCmd(cmd);
        const [_spawnOptionsOpt, _toCloseFdList] = CmdInternal.tryPrepareSpawnOptions(runOpts ?? {});
        let _procResult = true;
        if (!_spawnOptionsOpt.isOk()) {
            _procResult = false;
        } else {
            _procResult = ProcessInternal.runAsyncCommandProc(cmd.commandName, cmd.commandArgs, _spawnOptionsOpt.unwrap(), waitList as ProcessInternal.AsyncWaitList);
        }
        _toCloseFdList.forEach((fd) => { FSInternal.closeFd(fd); });
        return _procResult;
    }

    namespace CmdInternal {
        function __helper_prepareStdioField(field: CmdRunOptStdioField_T, io: "in" | "out" | "err"): NOTSInternal.Optional<Fd_T | "inherit" | "pipe" | "ignore"> {
            const _fieldDefaultFd = (io === "in") ? 0 : (io === "out") ? 1 : 2;
            const _readFromIt     = (io === "in") ? true : false;

            if (field === "inherit" || field === "pipe" || field === "ignore") {
                return NOTSInternal.Optional.Ok(field);
            } else if (field === _fieldDefaultFd || field === undefined) {
                return NOTSInternal.Optional.Ok("inherit");
            }
            let _fieldFd!: Fd_T;
            if (typeof(field) === "number") { 
                _fieldFd = field;
            } else {
                let _optFd = (_readFromIt) ? FSInternal.getFdForRead(field) : FSInternal.getFdForWrite(field);
                if (!_optFd.isOk()) {
                    return NOTSInternal.Optional.None();
                }
                _fieldFd = _optFd.unwrap();
            }
            return NOTSInternal.Optional.Ok(_fieldFd);
        }


        /**
         * Prepares the object of type `SpawnOptions` for calling `spawn` or `spawnSync` function.
         * Logs errors incase of failure.
         *
         * @returns A tuple like array with first field containing spawn options and second field containing list of file descriptors to close.
         *          You must close the file descriptors per preparation failure or spawn failure.
         *
         * @attention Function does not auto close file descriptors even if preparation fails mid preparation.
         */
        export function tryPrepareSpawnOptions(opts: CmdRunOpt_T): [NOTSInternal.Optional<SpawnOptions>, readonly Fd_T[]] {
            let   _spanwOption = NOTSInternal.Optional.None<SpawnOptions>();
            const _toCloseFdList: Fd_T[] = [];
            const _cwd = ((!opts.cwd) 
                ? undefined
                : (opts.cwd instanceof Buffer)
                ? (opts.cwd.toString("utf8"))
                : opts.cwd) as (string | URL | undefined);

            if (_cwd) {
                const _dirfiletype = nots_getFiletype(_cwd);
                if (_dirfiletype !== Filetype_E.FILE_TYPE_DIRECTORY) {
                    nots_log(LogLevel_E.LOG_LEVEL_ERROR, `'CmdRunOpt_T.cwd' field points to path with filetype: ${FSInternal.__helper_getFiletypeString(_dirfiletype)}`);
                    return [_spanwOption, _toCloseFdList];
                }
            }

            let _stdinOpt = __helper_prepareStdioField(opts.stdin, "in");
            if (!_stdinOpt.isOk()) { return [_spanwOption, _toCloseFdList]; }
            else if (typeof(_stdinOpt.unwrap()) === "number") { _toCloseFdList.push(_stdinOpt.unwrap() as Fd_T); }

            let _stdoutOpt = __helper_prepareStdioField(opts.stdout, "out");
            if (!_stdoutOpt.isOk()) { return [_spanwOption, _toCloseFdList]; }
            else if (typeof(_stdoutOpt.unwrap()) === "number") { _toCloseFdList.push(_stdoutOpt.unwrap() as Fd_T); }

            let _stderrOpt = __helper_prepareStdioField(opts.stderr, "err");
            if (!_stderrOpt.isOk()) { return [_spanwOption, _toCloseFdList]; }
            else if (typeof(_stderrOpt.unwrap()) === "number") { _toCloseFdList.push(_stderrOpt.unwrap() as Fd_T); }

            _spanwOption = NOTSInternal.Optional.Ok<SpawnOptions>({
                cwd  : _cwd,
                env  : opts.env,
                shell: opts.shell,
                stdio: [_stdinOpt.unwrap(), _stdoutOpt.unwrap(), _stderrOpt.unwrap()]
            });
            return [_spanwOption, _toCloseFdList];
        };

        export function logCmd(cmd: Cmd_T): void {
            nots_log(LogLevel_E.LOG_LEVEL_INFO, `${cmd.commandName} ${cmd.commandArgs.join(' ')}`);
        }
    }

    namespace ProcessInternal {
        export function runSyncCommandProc(command: string, commandArgList: readonly string[], options: SpawnOptions): boolean {
            const _beginMS    = performance.now();
            const _procObject = spawnSync(command, commandArgList, options);
            const _endMS    = performance.now();
            if (_procObject.error) {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not start command process: ${_procObject.error.message}`);
                return false;
            }

            if (_procObject.signal) {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Command process was terminated by signal: ${_procObject.signal}`);
                return false;
            }

            if (_procObject.status !== 0) {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Command exited with exit code: ${_procObject.status}`);
                return false;
            }
            nots_log(LogLevel_E.LOG_LEVEL_INFO, `Command process took '${((_endMS - _beginMS) / 1000).toFixed(2)}' secs to finish`);
            return true;
        }

        /**
         * Creates `AsyncProcess` object that auto attaches lifetime management handlers upon creation.
         */
        class AsyncProcess {
            constructor(childProcess: ChildProcess) {
                this.childProc_p = childProcess;
                this.pid_p = this.childProc_p.pid;
                this.attachHandlers();
            }

            pid(): NOTSInternal.Optional<number> {
                if (this.pid_p !== undefined) {
                    return NOTSInternal.Optional.Ok(this.pid_p!);
                }
                return NOTSInternal.Optional.None();
            }

            /**
             * @returns true If process is invalid or process has closed (not necessarily without interruption)
             */
            isRunning(): boolean {
                return !this.promise_p.isSettled();
            }

            async durationMS(): Promise<NOTSInternal.Optional<number>> {
                if (this.pid_p === undefined) { return NOTSInternal.Optional.None(); }
                await this.waitToFinish();
                const _endMS = this.endTimestamp_p!;
                const _beginMS = this.beginTimestamp_p!;
                return NOTSInternal.Optional.Ok(_endMS - _beginMS);
            }

            /**
             * @returns `Promise<Result<string, string>>`
             *          Value of result contains logged message from async process.
             *          Error of result contains error  message from async process.
             */
            async waitToFinish(): Promise<NOTSInternal.Result<string, string>> {
                return await this.promise_p.getResult();
            }

            kill(signal?: NodeJS.Signals | undefined): NOTSInternal.Result<boolean, string> {
                if (!this.isRunning()) {
                    return NOTSInternal.Result.Err(`Could not kill process: Process is not running`);
                }
                let _success!: boolean;
                try {
                    _success = this.childProc_p.kill(signal);
                } catch (err) {
                    return NOTSInternal.Result.Err(`Could not kill process: ${(err as any).message}`);
                }

                return NOTSInternal.Result.Ok(_success);
            }

            private attachHandlers(): void {
                this.childProc_p.on("error", (err: Error) => {
                    this.promise_p.reject(`Could not start command process: ${err.message}`);
                });

                this.childProc_p.on("spawn", () => {
                    this.beginTimestamp_p = performance.now();
                });

                this.childProc_p.on("close", (code: number | undefined, signal: NodeJS.Signals | null) => {
                    this.endTimestamp_p = performance.now();
                    if (this.promise_p.isSettled()) { return; } // rejected by `error` event you cannot do anything from here

                    if (signal !== null) {
                        this.promise_p.reject(`Command process pid: '${this.pid_p}' was terminated by signal: ${signal}`);
                    } else if (code !== 0) {
                        this.promise_p.reject(`Command pid: '${this.pid_p}' exited with exit code: ${code}`);
                    } else {
                        const _endMS = this.endTimestamp_p!;
                        const _beginMS = this.beginTimestamp_p!;
                        this.promise_p.resolve(`Command pid: '${this.pid_p}' process took '${((_endMS - _beginMS) / 1000).toFixed(2)}' secs to finish`);
                    }
                });
            }

            private childProc_p: ChildProcess;
            private pid_p      : number | undefined = undefined;

            private beginTimestamp_p : number | undefined = undefined; 
            private endTimestamp_p   : number | undefined = undefined; 

            private promise_p = new NOTSInternal.DeferredPromise<string, string>();
        }

        export class AsyncWaitList {
            constructor() {
            }

            addProcess(proc: AsyncProcess): NOTSInternal.FreeListHandler_T {
                return this.freeList_p.insertElement(proc);
            }

            /**
             * @returns true if all the processes exited normally
             */
            async waitAll(): Promise<boolean> {
                let _allExitedNormally = true;
                let _identifiersToDelete: NOTSInternal.FreeListHandler_T[] = [];
                this.freeList_p.forEach((_: AsyncProcess, identifier: NOTSInternal.FreeListHandler_T) => {
                    _identifiersToDelete.push(identifier);
                });
                for (let i = 0; i < _identifiersToDelete.length; ++i) {
                    let _result = await this.waitAndDelete(_identifiersToDelete[i]!);
                    if (_result === false) { _allExitedNormally = false; }
                }
                return _allExitedNormally;
            }

            private async waitAndDelete(identifier: NOTSInternal.FreeListHandler_T): Promise<boolean> {
                const _asyncProc = this.freeList_p.deleteElement(identifier).unwrap();
                const _result = (await _asyncProc.waitToFinish());
                if (_result.isError()) {
                    nots_log(LogLevel_E.LOG_LEVEL_ERROR, _result.unwrapError());
                } else {
                    nots_log(LogLevel_E.LOG_LEVEL_INFO, _result.unwrap());
                }
                return !_result.isError();
            }

            private freeList_p = new NOTSInternal.FreeListArray<AsyncProcess>();
        }

        export function runAsyncCommandProc(command: string, commandArgList: readonly string[], options: SpawnOptions, waitList: AsyncWaitList): boolean {
            const _asyncProc = new AsyncProcess(spawn(command, commandArgList, options));
            let _isOk =_asyncProc.pid().isOk(); 
            if (_isOk) { waitList.addProcess(_asyncProc); }
            return _isOk;
        }
    }
}
