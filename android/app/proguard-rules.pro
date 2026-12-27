# Keep JavaScriptInterface bridge so R8 does not strip or obfuscate JS-callable methods
-keepattributes JavascriptInterface
-keepclassmembers class * {
    @android.webkit.JavascriptInterface <methods>;
}
-keep public class com.lokiprimex.app.WebAppInterface {
    public *;
}

# Keep Android components referenced by AndroidManifest.xml
-keep public class com.lokiprimex.app.MainActivity { *; }
-keep public class com.lokiprimex.app.AssistantActivity { *; }
-keep public class com.lokiprimex.app.LokiQuickWidget { *; }
-keep public class com.lokiprimex.app.LokiTileService { *; }

# Keep stack trace line numbers for easier debugging
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile

# Suppress harmless warnings from transitive libs
-dontwarn kotlin.**
-dontwarn org.jetbrains.**
-dontwarn io.noties.markwon.**
