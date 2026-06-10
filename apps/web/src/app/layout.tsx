import { ThemeProvider } from "next-themes";
import Script from "next/script";
import "./globals.css";
import { Toaster } from "../components/ui/sonner";
import { ChangelogNotification } from "@/changelog/components/changelog-notification";
import { TooltipProvider } from "../components/ui/tooltip";
import { baseMetaData } from "./metadata";
import { webEnv } from "@/env/web";
import { Inter } from "next/font/google";
import { ScormStudioHandshakeProvider } from "@/components/scorm-studio-handshake-provider"; // scorm-studio-embed

const siteFont = Inter({ subsets: ["latin"] });

export const metadata = baseMetaData;

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				{/* scorm-studio-embed: botid removed */}
				{/* scorm-studio-embed: react-scan removed */}
				{/* scorm-studio-embed: handshake ready inline (garantit le chargement sur /projects avant hydration React) */}
				<script
					dangerouslySetInnerHTML={{
						__html: `(function(){try{if(window.parent===window)return;var o=(${JSON.stringify(
							(process.env.NEXT_PUBLIC_SCORM_STUDIO_PARENT_ORIGINS ?? "")
								.split(",")
								.map((s) => s.trim())
								.filter(Boolean),
						)});function s(){try{window.parent.postMessage({type:"scorm-studio:ready"},o[0]||"*");}catch(e){}}s();var t=setInterval(function(){if(!window.__scS)s();},2000);setTimeout(function(){clearInterval(t);},30000);window.addEventListener("message",function(e){if(e.source!==window.parent)return;if(o.length&&!o.some(function(x){return x===e.origin;}))return;if(e.data&&e.data.type==="scorm-studio:init"){window.__scS=true;clearInterval(t);if(e.data.payload&&e.data.payload.parentOrigin)window.__scormStudioParentOrigin=e.data.payload.parentOrigin;}});}catch(e){}})();`,
					}}
				/>
</head>
			<body className={`${siteFont.className} font-sans antialiased`}>
				<ThemeProvider
					attribute="class"
					defaultTheme="light"
					disableTransitionOnChange={true}
				>
					<TooltipProvider>
						<Toaster />
						<ScormStudioHandshakeProvider />
						{/* scorm-studio-embed: analytics removed */}
{children}
					</TooltipProvider>
				</ThemeProvider>
			</body>
		</html>
	);
}
