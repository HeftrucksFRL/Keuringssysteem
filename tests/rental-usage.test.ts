import test from 'node:test';
import assert from 'node:assert/strict';
import {rentalUsageDetails} from '../lib/rental';
test('rental overview shows distinct machine identifiers and the renting customer location',()=>{
 const machine={brand:'Still',model:'R50-15',internalNumber:'401',machineNumber:'M-999',serialNumber:'SER-123'};
 const customer={companyName:'Agrishop Kuipers',address:'Klantstraat 10',city:'Sneek'};
 assert.deepEqual(rentalUsageDetails({},customer,machine),{name:'Still',type:'R50-15',internalNumber:'401',serialNumber:'SER-123',customer:'Agrishop Kuipers',location:'Klantstraat 10, Sneek'});
 assert.equal(rentalUsageDetails({transport:{address:'Werkadres 8, Drachten'}},customer,machine).location,'Werkadres 8, Drachten');
 assert.equal(rentalUsageDetails({transport:{address:'  '}},customer,machine).location,'Klantstraat 10, Sneek');
});
test('unknown machine fields are explicit and a machine number never masquerades as an internal or serial number',()=>{
 const row=rentalUsageDetails({},null,{machineNumber:'M-999'});
 assert.equal(row.internalNumber,'Niet ingevuld');assert.equal(row.serialNumber,'Niet ingevuld');assert.equal(row.customer,'Klant niet beschikbaar');assert.equal(row.location,'Locatie niet ingevuld');
});
