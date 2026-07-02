/**
 **************************************************************************************************

 @file nots.ts
 This file is only served as utility file for other files used as scripts.
 Do not execute this file directly.

 This file is not fully implemented.
 Use this file with caution.

 **************************************************************************************************

 Conventions
 1. Types
    - All typesdefs execpt enums must be suffixed with "_T"
    - Enum types must be suffixed with "_E"
 2. Functions
    - All user exported functions must be prefixed with "nots_" (execpt NOTSInternal, they need not to have "nots_" prefix)
    - Helper functions that are not direcly part of some API must be prefixed with "__helper_"
 3. Variables
    - Local variables must be prefixed with '_'
    - Global variables must be UPPER_CASED
 4. Class definitions
    - Private members must be suffixed with "_p"
    - Static  members must be UPPER_CASED. ("_p" suffix with convert to "_P" for private static members)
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
        10, public  static member(s)
        11. private static member(s)

 **************************************************************************************************

 TODO (s)
 - Provide api to set and get `_currentLogHandler` in Log-module.
 - Add more functionalities to `StringView` class
   Some of which I can think of:
     1. compareView
     2. compareString
     3. startsWith
     4. endsWith
     5. find
     6. rfind
 - Use `NodeJS.ErrnoException` instead of `any` as error type for wrapped callbacks of node module
 - Add documentation for Runtime module
 - Add symlinks's copy implementation

 **************************************************************************************************

 Revision history
 Version 0.1.0      Initialized with few modules to work with.
                    New include(s):
                      1. Result<T, E> class
                      2. Logging module
                      3. Runtime module
                      4. StringView class
 Version 0.2.0      Added Filesystem module featuring basic operations of any fs api.

 **************************************************************************************************
 */

// Node dependencies
import { closeSync, fstatSync, mkdirSync, openSync, PathLike, readdirSync, readSync ,  rmSync,  Stats, statSync, writeSync } from "node:fs";
import process from "node:process";
import { constants as FSConstants }  from "node:fs";
import { fileURLToPath } from "node:url";

// Internal API
namespace NOTSInternal {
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

        private value_p!: T;
        private error_p!: E;
    }
}

// Log Module
export namespace NOTS {
    export enum LogLevel_E {
        LOG_LEVEL_INFO ,
        LOG_LEVEL_WARN ,
        LOG_LEVEL_ERROR,
    };

    export type LogHandler_T = (logLevel: LogLevel_E, logMessage: string) => void;
    export const defaultLogHandler : LogHandler_T = function (logLevel: LogLevel_E, logMessage: string): void {
        let _outputString = ``;
        let _ansiString   = ``;
        switch (logLevel) {
            case LogLevel_E.LOG_LEVEL_INFO : _outputString += "[INFO]  "; _ansiString = `\x1b[36m`; break;
            case LogLevel_E.LOG_LEVEL_WARN : _outputString += "[WARN]  "; _ansiString = `\x1b[33m`; break;
            case LogLevel_E.LOG_LEVEL_ERROR: _outputString += "[ERROR] "; _ansiString = `\x1b[31m`; break;
        }
        _outputString += (logMessage + '\n');
        const _colCount = process.stdout.columns ?? 0;
        const _indentString = ' '.repeat("[ERROR] ".length);
        if (_indentString.length >= _colCount) {
            process.stdout.write(_outputString);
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
        process.stdout.write(_ansiString + _indentedOutput + `\x1b[0m`);
    }
    let _currentLogHandler: LogHandler_T = defaultLogHandler;

    export function nots_log(logLevel: LogLevel_E, message: string): void {
        _currentLogHandler(logLevel, message);
    }
}

// Runtime module
export namespace NOTS {
    /**
     * Simply pass `import.meta` to `constructor`.
     *
     * API:
     * `__FILE__` getter returns current file path
     * `__LINE__` getter returns current line number on which its accessed. Returns 0 on failure.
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
                    const _stackLine = _obj.stack.split('\n')[1] as string;
                    const _match     = _stackLine.match(/:(\d+):\d+\)?$/);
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
        public  __LINE__!: Readonly<string>;
        private filePath_p: string;
    }

    export function nots_unReachablePointAbort(message: string, filePath: string, lineNumber: number): never {
        process.stderr.write(`Unreachable '${filePath}:${lineNumber}'[MESSAGE] \n${message}\n`);
        process.abort();
    }
}

// String utilities
export namespace NOTS {
    /**
     * @note The implementation is strict.
     *       Exceptions are thrown to indicate failure instead of returning something like (ReturnValueType | undefined).
     *       Documentation is provided for functions that thows, along with when they throw.
     *
     * @note Use `StringView.crateFromString(...)` for construction of `StringView` class object.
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
            if (offset < 0 || offset > this.length || offset != Math.floor(offset)) {
                throw Error("Parameter 'offset' is not valid. offset: " + offset.toString());
            } else if (maxLength < 0 || maxLength != Math.floor(maxLength)) {
                throw Error("Parameter 'maxLength' is not valid. maxLength: " + maxLength.toString());
            }
            const _length = Math.min(this.length - offset, maxLength);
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
            if (offset < 0 || offset > this.length || offset != Math.floor(offset)) {
                throw Error("Parameter 'offset' is not valid. offset: " + offset.toString());
            } else if (maxLength < 0 || maxLength != Math.floor(maxLength)) {
                throw Error("Parameter 'maxLength' is not valid. maxLength: " + maxLength.toString());
            }
            const _length = Math.min(this.length - offset, maxLength);
            return this.parentString_p.substring(this.offset + offset, this.offset + offset + _length);
        }

        /**
         * Compares the string value stored. Not instances.
         */
        isEqualToView(view: StringView): boolean {
            if (view === this) { return true; }
            if (view.length !== this.length) { return false; }
            for (let i = 0; i < this.length; ++i) {
                if (this.at(i) !== view.at(i)) { return false; }
            }
            return true;
        }

        /**
         * Compares the string value stored.
         */
        isEqualToString(str: string): boolean {
            if (str.length !== this.length) { return false; }
            for (let i = 0; i < this.length; ++i) {
                if (this.at(i) !== str.at(i)) { return false; }
            }
            return true;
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

        static readonly NO_POSITION = -1;
    };
}

// Filesystem module
export namespace NOTS {
    export type ObjectReference_T<T extends Object> = T;
    export type Filepath_T  = PathLike;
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

    // function nots_copyDirectoryRecursively(sourcePath: Filepath_T, destPath: Filepath_T): boolean;
    // function nots_writeEntireFile(path: Filepath_T, fileContent: Filecontent_T): boolean;
    // function nots_deleteFile(path: Filepath_T): boolean;

    /**
     * @return true if the directory exists
     */
    export function nots_makeDirectoryIfNotExists(path: Filepath_T): boolean {
        const _result = NOTSInternal.Result.wrappedCallbackResult<string, any>(mkdirSync, path, 0o0755);
        if (_result.isError()) {
            const _error = _result.unwrapError();
            if (_error.code !== "EEXISTS") {
                nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Connot create directory '${nots_filepathToString(path)}': ${_error.message}`);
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
     * Appends to `children`.
     * Tip - Clear the `children` array before use
     */
    export function nots_readEntireDirectory(path: Filepath_T, children: ObjectReference_T<Filepaths_T>): boolean {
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
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not get stats fo file '${nots_filepathToString(sourcePath)}': '${_result_src_stat.unwrapError().message}'`);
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
                    if (_children[i] === "." || _children[i] === "..") { continue; }
                    if (!nots_copyDirectoryRecursively( nots_filepathToString(sourcePath) + "/" + _children[i], nots_filepathToString(destPath) + "/" + _children[i])) { return false; }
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

    export function nots_writeEntireFile<T extends NodeJS.ArrayBufferView>(path: Filepath_T, content: T): boolean {
        const _result_fd = NOTSInternal.Result.wrappedCallbackResult<number, any>(openSync, path, FSConstants.O_WRONLY | FSConstants.O_CREAT);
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

    export function nots_deleteFile(path: Filepath_T): boolean {
        nots_log(LogLevel_E.LOG_LEVEL_INFO, `Deleteing '${nots_filepathToString(path)}'`);
        const _result = NOTSInternal.Result.wrappedCallbackResult<void, any>(rmSync, path);
        if (_result.isError()) {
            nots_log(LogLevel_E.LOG_LEVEL_ERROR, `Could not delete '${nots_filepathToString(path)}': ${_result.unwrapError().message}`);
            return false;
        }
        return true;
    }
}
