const fs=require('node:fs'),http=require('node:http');
const root=process.argv[2];
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 const m=/^\/chunk-(\d+)\.gz$/.exec(u.pathname);
 const file=u.pathname==='/index.gz'?'index.json.gz':m&&Number(m[1])<10?'chunk-'+m[1]+'.json.gz':null;
 if(!file)return res.writeHead(404).end();
 const b=fs.readFileSync(root+'/'+file);
 const interrupted=m?.[1]==='1'&&u.searchParams.get('run')?.startsWith('fault-')&&u.searchParams.get('seq')==='0';
 const max=interrupted?Math.floor(b.length/2):b.length;
 res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':b.length,'Cache-Control':'no-store'});
 res.flushHeaders();
 const t=performance.now()+80;
 let sent=0;
 const h=setInterval(()=>{
   const n=Math.min(max,Math.floor(Math.max(0,performance.now()-t)*125));
   if(n>sent){res.write(b.subarray(sent,n));sent=n;}
   if(sent===max){clearInterval(h);if(interrupted)res.destroy();else res.end();}
 },8);
 res.on('close',()=>{clearInterval(h);console.log('TX',u.pathname,sent,interrupted);});
}).listen(8877,'127.0.0.1');
