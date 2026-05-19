import { readFileSync } from 'fs';
import { basename } from 'path';
import 'dotenv/config';

const TOKEN = process.env.META_ACCESS_TOKEN;
const ACCOUNT = 'act_2001386163794347'; // conta correta que aceita criativos

async function uploadImage(filePath) {
  const fileBuffer = readFileSync(filePath);
  const base64 = fileBuffer.toString('base64');
  const filename = basename(filePath);

  const form = new FormData();
  const binary = Buffer.from(base64, 'base64');
  const blob = new Blob([binary], { type: 'image/png' });
  form.append(filename, blob, filename);

  const url = new URL(`https://graph.facebook.com/v21.0/${ACCOUNT}/adimages`);
  url.searchParams.set('access_token', TOKEN);

  const res = await fetch(url.toString(), { method: 'POST', body: form });
  const data = await res.json();
  if (data.error) throw new Error(JSON.stringify(data.error));

  const imgData = Object.values(data.images)[0];
  return { hash: imgData.hash, url: imgData.url, filename };
}

const files = [
  'D:/felipe.fadel/viva-vr-cofre/VivaVr/Outputs/ads/003-restaurante-confianca/story-1080/post-p1-phone-float-light-story.png',
  'D:/felipe.fadel/viva-vr-cofre/VivaVr/Outputs/ads/003-restaurante-confianca/story-1080/post-p2-phone-float-light-story.png',
  'D:/felipe.fadel/viva-vr-cofre/VivaVr/Outputs/ads/003-restaurante-confianca/story-1080/post-p3-phone-float-light-story.png',
];

for (const f of files) {
  const result = await uploadImage(f);
  console.log(JSON.stringify(result));
}
