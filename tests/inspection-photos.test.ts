import assert from "node:assert/strict";
import test from "node:test";
import { storeInspectionPhotos } from "../lib/attachments";
import type { InspectionAttachmentRecord } from "../lib/domain";

test("alle nieuwe foto's worden ook bij het bijwerken van een keuring verwerkt", async () => {
  const storedNames: string[] = [];
  const photos = [
    { fileName: "voorzijde.jpg", contentType: "image/jpeg", buffer: Buffer.from("voorzijde") },
    { fileName: "typeplaatje.jpg", contentType: "image/jpeg", buffer: Buffer.from("typeplaatje") }
  ];

  const attachments = await storeInspectionPhotos(
    "inspection-1",
    photos,
    async (inspectionId, photo): Promise<InspectionAttachmentRecord> => {
      storedNames.push(photo.fileName);
      return {
        id: `${inspectionId}-${photo.fileName}`,
        inspectionId,
        kind: "photo",
        fileName: photo.fileName,
        storagePath: `inspections/${inspectionId}/photos/${photo.fileName}`,
        mimeType: "image/jpeg",
        createdAt: "2026-08-20T00:00:00.000Z"
      };
    }
  );

  assert.deepEqual(storedNames, ["voorzijde.jpg", "typeplaatje.jpg"]);
  assert.equal(attachments.length, 2);
});

test("een opslagfout wordt zichtbaar en niet stil genegeerd", async () => {
  await assert.rejects(
    () =>
      storeInspectionPhotos(
        "inspection-1",
        [{ fileName: "foto.jpg", contentType: "image/jpeg", buffer: Buffer.from("foto") }],
        async () => {
          throw new Error("opslag geweigerd");
        }
      ),
    /opslag geweigerd/
  );
});

import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {readInspectionPhotoMailAttachments} from '../lib/attachments';
test('mail reads saved photos and excludes report files',async()=>{
 const previous=process.env.LOCAL_TEST_MODE;process.env.LOCAL_TEST_MODE='1';
 const directory=await mkdtemp(path.join(os.tmpdir(),'inspection-mail-'));
 try{
  const storagePath=path.join(directory,'foto.jpg');await writeFile(storagePath,Buffer.from('saved-photo'));
  const photo:InspectionAttachmentRecord={id:'photo',inspectionId:'test',kind:'photo',fileName:'foto.jpg',storagePath,mimeType:'image/jpeg',createdAt:'2026-12-02T10:00:00Z'};
  const files=await readInspectionPhotoMailAttachments([photo,{...photo,kind:'pdf',storagePath:'missing-report.pdf'}]);
  assert.equal(files.length,1);assert.equal(files[0].filename,'foto.jpg');assert.equal(files[0].content.toString(),'saved-photo');
  await assert.rejects(()=>readInspectionPhotoMailAttachments([{...photo,storagePath:path.join(directory,'missing.jpg')}]));
 }finally{await rm(directory,{recursive:true,force:true});if(previous===undefined)delete process.env.LOCAL_TEST_MODE;else process.env.LOCAL_TEST_MODE=previous;}
});
