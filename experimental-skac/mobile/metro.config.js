const {getDefaultConfig}=require('expo/metro-config');
const c=getDefaultConfig(__dirname);
c.resolver.assetExts.push('skmotion');
const skia=require('node:path').join(__dirname,'node_modules/react-native-skia');
c.resolver.resolveRequest=(context,name,platform)=>{
 if(name==='react-native-skia'||name.startsWith('react-native-skia/')){
  const from={...context,originModulePath:require('node:path').join(__dirname,'index.js')};
  return context.resolveRequest(from,name,platform);
 }
 return context.resolveRequest(context,name,platform);
};
c.maxWorkers=2;
module.exports=c;
