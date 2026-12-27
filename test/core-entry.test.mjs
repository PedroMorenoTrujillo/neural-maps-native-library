import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import * as core from '@neural-maps/core';
import * as native from '@neural-maps/native/core';

test('component imports resolve to the ESM entry for both loader conditions',()=>{
  const entry='@neural-maps/native/core';
  assert.equal(createRequire(import.meta.url).resolve(entry),fileURLToPath(import.meta.resolve(entry)));
  for(const name of ['prepareMap','importSvgMap','prepareRouteLayer','preparePointLayer','planMap']){
    assert.equal(typeof native[name],'function');
  }
  for(const name of Object.keys(native))assert.equal(native[name],core[name],name);
});
