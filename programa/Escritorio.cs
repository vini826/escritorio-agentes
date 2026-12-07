// Escritório dos agentes: programa da bandeja do Windows.
// Liga o servidor (Node embutido) escondido, abre o escritório numa janela própria e mostra os avisos do Windows.
// Compilado com o csc do .NET Framework 4 (C# 5): sem interpolação de string nem operador ?.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("Escritório dos agentes")]
[assembly: AssemblyProduct("Escritório dos agentes")]
[assembly: AssemblyDescription("Mostra as sessões do Claude Code e os subagentes trabalhando")]

static class Programa
{
    const int PORTA = 3377;
    const string NOME = "Escritório dos agentes";
    const string CHAVE_RUN = @"Software\Microsoft\Windows\CurrentVersion\Run";
    const string VALOR_RUN = "EscritorioAgentes";

    static string pastaPrograma;
    static string pastaDados;
    static string arquivoConfig;
    static string arquivoLog;
    static NotifyIcon icone;
    static Control ui;
    static Process servidor;
    static IntPtr trabalho = IntPtr.Zero;
    static volatile bool saindo;
    static Mutex unico;
    static Dictionary<string, string> config = new Dictionary<string, string>();
    static ToolStripMenuItem itemAvisos, itemIniciar, itemHook;

    static string Url { get { return "http://localhost:" + PORTA; } }

    [STAThread]
    static void Main(string[] args)
    {
        bool primeiro;
        unico = new Mutex(true, "EscritorioDosAgentes.Instancia", out primeiro);
        pastaPrograma = AppDomain.CurrentDomain.BaseDirectory;
        pastaDados = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "EscritorioAgentes");
        Directory.CreateDirectory(pastaDados);
        arquivoConfig = Path.Combine(pastaDados, "config.txt");
        arquivoLog = Path.Combine(pastaDados, "servidor.log");

        if (!primeiro)
        {
            // Já está rodando: só abre a janela.
            AbreJanela();
            return;
        }

        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        LeConfig();
        ui = new Control();
        ui.CreateControl();

        PreparaTrabalho();
        IniciaServidor();

        icone = new NotifyIcon();
        try { icone.Icon = new Icon(Path.Combine(pastaPrograma, "escritorio.ico")); }
        catch { icone.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); }
        icone.Text = NOME;
        icone.ContextMenuStrip = MontaMenu();
        icone.DoubleClick += delegate { AbreJanela(); };
        icone.BalloonTipClicked += delegate { AbreJanela(); };
        icone.Visible = true;

        var vigia = new System.Windows.Forms.Timer();
        vigia.Interval = 5000;
        vigia.Tick += delegate
        {
            if (!saindo && (servidor == null || servidor.HasExited)) IniciaServidor();
        };
        vigia.Start();

        var leitor = new Thread(LeAvisos);
        leitor.IsBackground = true;
        leitor.Start();

        bool oculto = Array.IndexOf(args, "--oculto") >= 0;
        if (!oculto)
        {
            ThreadPool.QueueUserWorkItem(delegate { AbreJanela(); });
        }
        else
        {
            ui.BeginInvoke(new Action(delegate
            {
                icone.ShowBalloonTip(4000, NOME, "Rodando aqui na bandeja. Clique duas vezes no ícone para abrir.", ToolTipIcon.Info);
            }));
        }

        Application.Run();
        unico.ReleaseMutex();
    }

    // ---------- menu ----------
    static ContextMenuStrip MontaMenu()
    {
        var m = new ContextMenuStrip();
        var abrir = new ToolStripMenuItem("Abrir o escritório");
        abrir.Font = new Font(abrir.Font, FontStyle.Bold);
        abrir.Click += delegate { ThreadPool.QueueUserWorkItem(delegate { AbreJanela(); }); };
        m.Items.Add(abrir);
        m.Items.Add(new ToolStripSeparator());

        itemAvisos = new ToolStripMenuItem("Avisos do Windows");
        itemAvisos.Checked = Config("avisos", "1") == "1";
        itemAvisos.Click += delegate
        {
            itemAvisos.Checked = !itemAvisos.Checked;
            config["avisos"] = itemAvisos.Checked ? "1" : "0";
            SalvaConfig();
        };
        m.Items.Add(itemAvisos);

        itemIniciar = new ToolStripMenuItem("Ligar junto com o Windows");
        itemIniciar.Checked = IniciaComWindows();
        itemIniciar.Click += delegate
        {
            DefineIniciarComWindows(!IniciaComWindows());
            itemIniciar.Checked = IniciaComWindows();
        };
        m.Items.Add(itemIniciar);

        itemHook = new ToolStripMenuItem("Avisos instantâneos do Claude Code");
        itemHook.ToolTipText = "Faz o aviso de \"esperando você\" chegar na hora. Vale para as sessões abertas depois de ligar.";
        itemHook.Click += delegate
        {
            bool ligar = !HookLigado();
            RodaNode("\"" + Path.Combine(pastaPrograma, @"app\instalar.mjs") + "\" " + (ligar ? "--porta " + PORTA : "--remover"));
            itemHook.Checked = HookLigado();
            icone.ShowBalloonTip(4000, NOME,
                itemHook.Checked ? "Avisos instantâneos ligados. Valem para as sessões do Claude abertas a partir de agora."
                                 : "Avisos instantâneos desligados.", ToolTipIcon.Info);
        };
        m.Items.Add(itemHook);
        m.Opening += delegate
        {
            itemHook.Checked = HookLigado();
            itemIniciar.Checked = IniciaComWindows();
        };

        m.Items.Add(new ToolStripSeparator());
        var pasta = new ToolStripMenuItem("Abrir a pasta de registros");
        pasta.Click += delegate { Process.Start("explorer.exe", "\"" + pastaDados + "\""); };
        m.Items.Add(pasta);
        var versao = new ToolStripMenuItem(NOME + " " + Assembly.GetExecutingAssembly().GetName().Version.ToString(3));
        versao.Enabled = false;
        m.Items.Add(versao);
        var sair = new ToolStripMenuItem("Sair");
        sair.Click += delegate { Sai(); };
        m.Items.Add(sair);
        return m;
    }

    static void Sai()
    {
        saindo = true;
        try { if (servidor != null && !servidor.HasExited) servidor.Kill(); } catch { }
        icone.Visible = false;
        icone.Dispose();
        Application.Exit();
    }

    // ---------- servidor ----------
    static void IniciaServidor()
    {
        // Um servidor que sobrou de outra execução prende a porta: encerra antes.
        foreach (var p in Process.GetProcessesByName("EscritorioNode"))
        {
            try { if (servidor == null || p.Id != servidor.Id) p.Kill(); } catch { }
        }
        try
        {
            if (File.Exists(arquivoLog) && new FileInfo(arquivoLog).Length > 1024 * 1024) File.Delete(arquivoLog);
        }
        catch { }

        var si = new ProcessStartInfo();
        si.FileName = Path.Combine(pastaPrograma, "EscritorioNode.exe");
        si.Arguments = "\"" + Path.Combine(pastaPrograma, @"app\server.mjs") + "\" --porta " + PORTA + " --dados \"" + pastaDados + "\"";
        si.WorkingDirectory = Path.Combine(pastaPrograma, "app");
        si.UseShellExecute = false;
        si.CreateNoWindow = true;
        si.RedirectStandardOutput = true;
        si.RedirectStandardError = true;
        si.StandardOutputEncoding = Encoding.UTF8;
        si.StandardErrorEncoding = Encoding.UTF8;
        try
        {
            servidor = Process.Start(si);
            if (trabalho != IntPtr.Zero) AssignProcessToJobObject(trabalho, servidor.Handle);
            servidor.OutputDataReceived += (s, e) => Registra(e.Data);
            servidor.ErrorDataReceived += (s, e) => Registra(e.Data);
            servidor.BeginOutputReadLine();
            servidor.BeginErrorReadLine();
        }
        catch (Exception ex)
        {
            Registra("Não consegui ligar o servidor: " + ex.Message);
        }
    }

    static readonly object travaLog = new object();
    static void Registra(string linha)
    {
        if (linha == null) return;
        lock (travaLog)
        {
            try { File.AppendAllText(arquivoLog, DateTime.Now.ToString("dd/MM HH:mm:ss") + "  " + linha + Environment.NewLine, Encoding.UTF8); } catch { }
        }
    }

    static bool ServidorNoAr()
    {
        try
        {
            var req = (HttpWebRequest)WebRequest.Create(Url + "/estado");
            req.Timeout = 1500;
            using (var r = (HttpWebResponse)req.GetResponse()) return r.StatusCode == HttpStatusCode.OK;
        }
        catch { return false; }
    }

    static void RodaNode(string argumentos)
    {
        try
        {
            var si = new ProcessStartInfo(Path.Combine(pastaPrograma, "EscritorioNode.exe"), argumentos);
            si.UseShellExecute = false;
            si.CreateNoWindow = true;
            using (var p = Process.Start(si)) p.WaitForExit(10000);
        }
        catch (Exception ex) { Registra("Falha ao rodar o Node: " + ex.Message); }
    }

    // ---------- janela ----------
    static void AbreJanela()
    {
        for (int i = 0; i < 40 && !ServidorNoAr(); i++) Thread.Sleep(250);
        string navegador = AchaNavegador();
        try
        {
            if (navegador != null)
            {
                string perfil = Path.Combine(pastaDados, "janela");
                Process.Start(navegador, "--app=" + Url + " --user-data-dir=\"" + perfil + "\" --window-size=1440,900 --no-first-run --no-default-browser-check");
            }
            else Process.Start(Url);
        }
        catch { try { Process.Start(Url); } catch { } }
    }

    static string AchaNavegador()
    {
        var candidatos = new List<string>();
        foreach (var exe in new[] { "msedge.exe", "chrome.exe" })
        {
            foreach (var raiz in new[] { Registry.CurrentUser, Registry.LocalMachine })
            {
                try
                {
                    using (var k = raiz.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
                    {
                        if (k != null && k.GetValue(null) != null) candidatos.Add(k.GetValue(null).ToString().Trim('"'));
                    }
                }
                catch { }
            }
        }
        string pf86 = Environment.GetEnvironmentVariable("ProgramFiles(x86)") ?? "";
        string pf = Environment.GetEnvironmentVariable("ProgramFiles") ?? "";
        string local = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        candidatos.Add(Path.Combine(pf86, @"Microsoft\Edge\Application\msedge.exe"));
        candidatos.Add(Path.Combine(pf, @"Microsoft\Edge\Application\msedge.exe"));
        candidatos.Add(Path.Combine(pf, @"Google\Chrome\Application\chrome.exe"));
        candidatos.Add(Path.Combine(pf86, @"Google\Chrome\Application\chrome.exe"));
        candidatos.Add(Path.Combine(local, @"Google\Chrome\Application\chrome.exe"));
        foreach (var c in candidatos) if (!string.IsNullOrEmpty(c) && File.Exists(c)) return c;
        return null;
    }

    // ---------- avisos do Windows ----------
    static void LeAvisos()
    {
        var json = new JavaScriptSerializer();
        json.MaxJsonLength = int.MaxValue;
        while (!saindo)
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create(Url + "/eventos");
                req.Timeout = 10000;
                req.ReadWriteTimeout = 60000; // o servidor manda um "ping" a cada 20 s
                using (var resp = req.GetResponse())
                using (var leitor = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                {
                    bool primeiraMensagem = true;
                    string linha;
                    while (!saindo && (linha = leitor.ReadLine()) != null)
                    {
                        if (!linha.StartsWith("data: ")) continue;
                        if (primeiraMensagem) { primeiraMensagem = false; continue; } // estado inicial: não repete avisos antigos
                        var estado = json.DeserializeObject(linha.Substring(6)) as Dictionary<string, object>;
                        if (estado == null || !estado.ContainsKey("avisos")) continue;
                        var lista = estado["avisos"] as object[];
                        if (lista == null) { var al = estado["avisos"] as ArrayList; if (al != null) lista = al.ToArray(); }
                        if (lista == null) continue;
                        foreach (var item in lista)
                        {
                            var av = item as Dictionary<string, object>;
                            if (av != null) MostraAviso(Convert.ToString(av["tipo"]), Convert.ToString(av["texto"]));
                        }
                    }
                }
            }
            catch { }
            if (!saindo) Thread.Sleep(3000);
        }
    }

    static void MostraAviso(string tipo, string texto)
    {
        if (Config("avisos", "1") != "1") return;
        if (JanelaDoEscritorioNaFrente()) return; // a própria janela já mostra e toca o som
        string titulo;
        ToolTipIcon tom = ToolTipIcon.Info;
        switch (tipo)
        {
            case "concluido": titulo = "✓ Operário entregou"; break;
            case "pronto": titulo = "Sua vez"; break;
            case "esperando": titulo = "❗ Esperando você"; tom = ToolTipIcon.Warning; break;
            case "travado": titulo = "❓ Sem sinal"; tom = ToolTipIcon.Warning; break;
            case "voltou": titulo = "Voltou ao escritório"; break;
            default: titulo = NOME; break;
        }
        ui.BeginInvoke(new Action(delegate { icone.ShowBalloonTip(6000, titulo, texto, tom); }));
    }

    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int max);
    static bool JanelaDoEscritorioNaFrente()
    {
        var sb = new StringBuilder(256);
        GetWindowText(GetForegroundWindow(), sb, 256);
        return sb.ToString().Contains(NOME);
    }

    // ---------- iniciar com o Windows ----------
    static bool IniciaComWindows()
    {
        using (var k = Registry.CurrentUser.OpenSubKey(CHAVE_RUN)) return k != null && k.GetValue(VALOR_RUN) != null;
    }
    static void DefineIniciarComWindows(bool ligar)
    {
        using (var k = Registry.CurrentUser.CreateSubKey(CHAVE_RUN))
        {
            if (ligar) k.SetValue(VALOR_RUN, "\"" + Application.ExecutablePath + "\" --oculto");
            else k.DeleteValue(VALOR_RUN, false);
        }
    }

    // ---------- hook do Claude ----------
    static bool HookLigado()
    {
        try
        {
            string arq = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), @".claude\settings.json");
            if (!File.Exists(arq)) return false;
            string hook = Path.Combine(pastaPrograma, @"app\hook.mjs").Replace('\\', '/');
            return File.ReadAllText(arq).Contains(hook);
        }
        catch { return false; }
    }

    // ---------- config ----------
    static string Config(string chave, string padrao)
    {
        string v;
        return config.TryGetValue(chave, out v) ? v : padrao;
    }
    static void LeConfig()
    {
        try
        {
            if (!File.Exists(arquivoConfig)) return;
            foreach (var l in File.ReadAllLines(arquivoConfig))
            {
                int i = l.IndexOf('=');
                if (i > 0) config[l.Substring(0, i).Trim()] = l.Substring(i + 1).Trim();
            }
        }
        catch { }
    }
    static void SalvaConfig()
    {
        var sb = new StringBuilder();
        foreach (var kv in config) sb.AppendLine(kv.Key + "=" + kv.Value);
        try { File.WriteAllText(arquivoConfig, sb.ToString()); } catch { }
    }

    // ---------- o servidor morre junto com o programa ----------
    [StructLayout(LayoutKind.Sequential)]
    struct LIMITE_BASICO
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct CONTADORES_IO
    {
        public ulong a, b, c, d, e, f;
    }
    [StructLayout(LayoutKind.Sequential)]
    struct LIMITE_ESTENDIDO
    {
        public LIMITE_BASICO Basico;
        public CONTADORES_IO Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string nome);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int classe, ref LIMITE_ESTENDIDO info, uint tamanho);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr processo);

    static void PreparaTrabalho()
    {
        try
        {
            trabalho = CreateJobObject(IntPtr.Zero, null);
            var info = new LIMITE_ESTENDIDO();
            info.Basico.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
            if (!SetInformationJobObject(trabalho, 9, ref info, (uint)Marshal.SizeOf(typeof(LIMITE_ESTENDIDO)))) trabalho = IntPtr.Zero;
        }
        catch { trabalho = IntPtr.Zero; }
    }
}
