import java.io.File;
import java.security.KeyStore;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.nio.charset.StandardCharsets;

/** Runs only in the user's terminal. Reads certificates, never retrieves a private key. */
public class SelectSigningAlias {
    record Entry(String alias, boolean privateEntry, String certificate) {}
    static String select(List<Entry> entries, String expected, String hint) {
        var matches=entries.stream().filter(e->e.privateEntry()&&e.certificate().equalsIgnoreCase(expected)
            &&(hint==null||hint.isBlank()||e.alias().equalsIgnoreCase(hint))).toList();
        if(matches.isEmpty())throw new IllegalArgumentException("ORIGINAL_CERTIFICATE_NOT_FOUND");
        if(matches.size()!=1)throw new IllegalArgumentException("MATCHING_ALIAS_NOT_UNIQUE");
        return matches.getFirst().alias();
    }
    public static void main(String[] args) {
        char[] password=null;
        try {
            var value=System.getenv("CHAZHI_STORE_PASSWORD");
            if(value==null||value.isEmpty())throw new IllegalArgumentException("PASSWORD_REQUIRED");
            password=value.toCharArray();
            var store=KeyStore.getInstance(new File(System.getenv("CHAZHI_STORE_FILE")),password);
            var entries=new ArrayList<Entry>();
            var aliases=store.aliases();
            while(aliases.hasMoreElements()) {
                var alias=aliases.nextElement();var certificate=store.getCertificate(alias);
                if(certificate!=null)entries.add(new Entry(alias,store.isKeyEntry(alias),HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded()))));
            }
            var alias=select(entries,"90505d2be97ea46b50839b2be2c79accfc335a73c70cc9e6837b8dc855b045b4",System.getenv("CHAZHI_KEY_ALIAS"));
            // ASCII transport avoids PowerShell console encoding corrupting a Chinese alias.
            System.out.println("ALIAS64:"+Base64.getEncoder().encodeToString(alias.getBytes(StandardCharsets.UTF_8)));
        } catch(IllegalArgumentException e) {
            var code=e.getMessage();
            System.err.println(List.of("PASSWORD_REQUIRED","ORIGINAL_CERTIFICATE_NOT_FOUND","MATCHING_ALIAS_NOT_UNIQUE").contains(code)?code:"KEYSTORE_PASSWORD_OR_FORMAT_ERROR");System.exit(2);
        } catch(Exception e) {System.err.println("KEYSTORE_PASSWORD_OR_FORMAT_ERROR");System.exit(2);
        } finally {if(password!=null)Arrays.fill(password,'\0');}
    }
}
