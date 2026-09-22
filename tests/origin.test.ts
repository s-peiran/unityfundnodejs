import {test} from 'node:test';
import assert from 'node:assert/strict';
import {appOrigin} from '../src/lib/origin';
test('standalone origin uses the public host instead of the bind address',()=>{
  const previous=process.env.APP_BASE_URL;delete process.env.APP_BASE_URL;
  assert.equal(appOrigin(new Request('http://0.0.0.0:3001/api/actions',{headers:{host:'localhost:3001'}})),'http://localhost:3001');
  if(previous!==undefined)process.env.APP_BASE_URL=previous;
});
test('configured production origin takes precedence over client headers',()=>{
  const previous=process.env.APP_BASE_URL;process.env.APP_BASE_URL='https://fund.example';
  assert.equal(appOrigin(new Request('http://0.0.0.0:3000/api/actions',{headers:{host:'attacker.example'}})),'https://fund.example');
  if(previous===undefined)delete process.env.APP_BASE_URL;else process.env.APP_BASE_URL=previous;
});
