import java.util.List;
public class SigningAliasTest {
 public static void main(String[] args) {
  String cert="a".repeat(64);int count=0;
  var good=new SelectSigningAlias.Entry("原签名密钥",true,cert);
  if(!SelectSigningAlias.select(List.of(good),cert,null).equals("原签名密钥"))throw new AssertionError();count++;
  try{SelectSigningAlias.select(List.of(new SelectSigningAlias.Entry("wrong",true,"b".repeat(64))),cert,null);throw new AssertionError();}catch(IllegalArgumentException e){if(!e.getMessage().equals("ORIGINAL_CERTIFICATE_NOT_FOUND"))throw e;}count++;
  try{SelectSigningAlias.select(List.of(new SelectSigningAlias.Entry("certificate-only",false,cert)),cert,null);throw new AssertionError();}catch(IllegalArgumentException e){}count++;
  try{SelectSigningAlias.select(List.of(good,new SelectSigningAlias.Entry("second",true,cert)),cert,null);throw new AssertionError();}catch(IllegalArgumentException e){if(!e.getMessage().equals("MATCHING_ALIAS_NOT_UNIQUE"))throw e;}count++;
  if(!SelectSigningAlias.select(List.of(good,new SelectSigningAlias.Entry("second",true,cert)),cert,"second").equals("second"))throw new AssertionError();count++;
  try{SelectSigningAlias.select(List.of(good),cert,"missing");throw new AssertionError();}catch(IllegalArgumentException e){}count++;
  System.out.println("Signing alias checks: "+count+"/6 passed (synthetic metadata; no keystore accessed).");
 }
}
