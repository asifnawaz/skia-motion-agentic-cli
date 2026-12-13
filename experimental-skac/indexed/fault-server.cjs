const fs=require('node:fs'),http=require('node:http');
const root=process.argv[2];
http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 const m=/^\/chunk-(\d+)\.gz$/.exec(u.pathname);
 if(!m || Number(m[1])>=10)return res.writeHead(404).end();
 const b=fs.readFileSync(root+'/chunk-'+m[1]+'.json.gz'), fault=u.searchParams.get('fault');
 res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':b.length,'Cache-Control':'no-store'});
 if(fault==='partial'){res.write(b.subarray(0,b.length>>1));setTimeout(()=>res.destroy(),250);return;}
 if(fault==='corrupt'){const x=Buffer.from(b);x[x.length>>1]^=1;return res.end(x);}
 if(fault==='slow'){res.flushHeaders();setTimeout(()=>{if(!res.destroyed)res.end(b);},1400);return;}
 return res.end(b);
}).listen(8875,'127.0.0.1');
