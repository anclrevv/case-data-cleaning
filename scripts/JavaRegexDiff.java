import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

public final class JavaRegexDiff {
  private static String decode(String value) {
    return new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
  }
  private static String encode(String value) {
    return Base64.getEncoder().encodeToString(value.getBytes(StandardCharsets.UTF_8));
  }
  public static void main(String[] args) throws Exception {
    try (BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
      for (String line; (line = in.readLine()) != null;) {
        String[] fields = line.split("\\t", -1);
        String source = decode(fields[0]);
        String replacement = decode(fields[1]);
        String input = decode(fields[2]);
        Matcher matcher = Pattern.compile(source).matcher(input);
        boolean hit = matcher.find();
        String output = Pattern.compile(source).matcher(input).replaceAll(replacement);
        System.out.println((hit ? "1" : "0") + "\t" + encode(output));
      }
    }
  }
}
