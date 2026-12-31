/**
 * Command line tool for the cloud resources importer.
 *
 * @packageDocumentation
 */
import { runCli } from './cli';

// Not process.exit, which can cut off output that is still being written.
runCli(process.argv.slice(2)).then(code => {
  process.exitCode = code;
});
