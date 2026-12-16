import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
const root=process.cwd();
const server=http.createServer(async(req,res)=>{
 const path=resolve(root,'.'+decodeURIComponent(new URL(req.url,'http://localhost').pathname));
 if(!path.startsWith(root+sep)){res.writeHead(403).end();return;}
 try {const actual=new URL(req.url,'http://localhost').pathname.endsWith('/')?path+sep+'index.html':path; const data=await readFile(actual);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.png':'image/png'})[extname(actual)]||'application/octet-stream');res.end(data);}catch{res.writeHead(404).end();}
});
server.listen(Number(process.argv[2]),'127.0.0.1');
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>process.exit(0)));
