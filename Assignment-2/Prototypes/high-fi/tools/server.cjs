'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'../src');
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.svg':'image/svg+xml','.json':'application/json; charset=utf-8'};
function start(port){const server=http.createServer((req,res)=>{let name;try{name=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end();return;}const target=path.resolve(root,'.'+(name==='/'?'/p01-query.html':name));if(target!==root&&!target.startsWith(root+path.sep)){res.writeHead(403).end();return;}fs.readFile(target,(err,body)=>{if(err){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'Content-Type':types[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store'}).end(body);});});server.once('error',err=>{if(err.code==='EADDRINUSE'&&port<5175)start(port+1);else{console.error(err.message);process.exitCode=1;}});server.listen(port,'127.0.0.1',()=>console.log('JiGo HiFi static preview: http://127.0.0.1:'+port));}
start(5173);
