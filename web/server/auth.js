/* 验证码发送：邮箱走 SMTP，手机号走阿里云短信；未配置通道时为开发模式（验证码回传 + 打印日志） */
const crypto=require('crypto');
const https=require('https');
const nodemailer=require('nodemailer');
const config=require('./config');

function genCode(){return String(crypto.randomInt(100000,1000000));}

function isEmail(s){return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);}
function isPhone(s){return /^1[3-9]\d{9}$/.test(s);}

async function sendEmailCode(to,code){
  const c=config.smtp;
  if(!c.host||!c.user||!c.pass){
    console.log(`[DEV][EMAIL] ${to} -> ${code}`);
    return {ok:true,dev:true};
  }
  const transporter=nodemailer.createTransport({host:c.host,port:c.port,secure:c.secure,auth:{user:c.user,pass:c.pass}});
  await transporter.sendMail({
    from:c.from,to,subject:'IdeaOrigin 登录验证码',
    text:`你的 IdeaOrigin 验证码是 ${code}，${config.codeTTL} 分钟内有效。如非本人操作请忽略。`,
    html:`<div style="font-family:sans-serif"><h2>IdeaOrigin</h2><p>你的登录验证码：</p><div style="font-size:32px;font-weight:bold;letter-spacing:6px">${code}</div><p style="color:#888">${config.codeTTL} 分钟内有效，如非本人操作请忽略。</p></div>`
  });
  return {ok:true,dev:false};
}

function percentEncode(str){
  return encodeURIComponent(str).replace(/[!'()*]/g,ch=>'%'+ch.charCodeAt(0).toString(16).toUpperCase());
}
function aliSign(params,secret){
  const sorted=Object.keys(params).sort();
  const canonical=sorted.map(k=>`${percentEncode(k)}=${percentEncode(String(params[k]))}`).join('&');
  const stringToSign=`POST&${percentEncode('/')}&${percentEncode(canonical)}`;
  const sig=crypto.createHmac('sha256',secret).update(stringToSign).digest('base64');
  return {signature:sig,body:canonical};
}
function sendSmsCode(phone,code){
  const s=config.sms;
  if(!s.accessKeyId||!s.accessKeySecret||!s.signName||!s.templateCode){
    console.log(`[DEV][SMS] ${phone} -> ${code}`);
    return Promise.resolve({ok:true,dev:true});
  }
  const params={
    Action:'SendSms',Version:'2017-05-25',RegionId:'cn-hangzhou',
    PhoneNumbers:phone,SignName:s.signName,TemplateCode:s.templateCode,
    TemplateParam:JSON.stringify({code}),
    AccessKeyId:s.accessKeyId,Timestamp:new Date().toISOString().replace(/\.\d{3}Z$/,'Z'),
    SignatureMethod:'HMAC-SHA256',SignatureVersion:'1.0',
    SignatureNonce:crypto.randomBytes(8).toString('hex')
  };
  const {signature,body}=aliSign(params,s.accessKeySecret);
  const payload=`${body}&Signature=${percentEncode(signature)}`;
  return new Promise((resolve,reject)=>{
    const req=https.request({hostname:'dysmsapi.aliyuncs.com',path:'/',method:'POST',
      headers:{'Content-Type':'application/x-www-form-urlencoded','Content-Length':Buffer.byteLength(payload)}},res=>{
      let data='';res.on('data',d=>data+=d);
      res.on('end',()=>{
        try{
          const j=JSON.parse(data);
          if(j.Code==='OK')resolve({ok:true,dev:false});
          else reject(new Error(`短信发送失败：${j.Code} ${j.Message||''}`));
        }catch(e){reject(new Error('短信服务响应异常：'+data.slice(0,120)));}
      });
    });
    req.on('error',reject);
    req.write(payload);req.end();
  });
}

async function sendCode(target,channel,code){
  if(channel==='email'){
    if(!isEmail(target))throw new Error('邮箱格式不正确');
    return sendEmailCode(target,code);
  }
  if(channel==='sms'){
    if(!isPhone(target))throw new Error('手机号格式不正确（中国大陆 11 位）');
    return sendSmsCode(target,code);
  }
  throw new Error('不支持的验证方式');
}

module.exports={genCode,isEmail,isPhone,sendCode};
