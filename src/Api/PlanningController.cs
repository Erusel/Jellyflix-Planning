using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using MediaBrowser.Common.Api;
using MediaBrowser.Common.Configuration;
using MediaBrowser.Controller.Library;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyflix.Planning.Api;

/// <summary>
/// Stockage du planning des séances, dans le dossier de configuration des plugins :
/// Jellyflix.Planning.json (le planning : lecture pour les utilisateurs autorisés, écriture pour les administrateurs),
/// Jellyflix.Planning.access.json (liste noire : utilisateurs privés de planning),
/// Jellyflix.Planning.journal.json (journal des modifications : qui, quand, quoi).
/// </summary>
[ApiController]
[Route("Jellyflix/Planning")]
[Authorize]
public sealed class PlanningController : ControllerBase
{
    /// <summary>Nombre d'entrées gardées dans le journal (les plus anciennes partent).</summary>
    private const int JournalMax = 1000;

    private const string UserIdClaim = "Jellyfin-UserId";
    private const string AdminRole = "Administrator";

    private static readonly SemaphoreSlim Lock = new(1, 1);
    private static readonly UTF8Encoding Utf8 = new(false);
    private static readonly JsonSerializerOptions Json = new() { WriteIndented = false };

    private readonly string _file;
    private readonly string _accessFile;
    private readonly string _journalFile;
    private readonly IUserManager _userManager;

    public PlanningController(IApplicationPaths applicationPaths, IUserManager userManager)
    {
        _file = Path.Combine(applicationPaths.PluginConfigurationsPath, "Jellyflix.Planning.json");
        _accessFile = Path.Combine(applicationPaths.PluginConfigurationsPath, "Jellyflix.Planning.access.json");
        _journalFile = Path.Combine(applicationPaths.PluginConfigurationsPath, "Jellyflix.Planning.journal.json");
        _userManager = userManager;
    }

    /// <summary>Le planning enregistré (exists = false s'il n'y en a pas encore). 403 pour un utilisateur sur liste noire.</summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    public async Task<ActionResult<PlanningResponse>> GetPlanning()
    {
        Response.Headers.CacheControl = "no-store";
        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (!IsAdmin() && IsBlocked(await ReadAccessAsync().ConfigureAwait(false)))
            {
                return StatusCode(StatusCodes.Status403Forbidden, "Pas d'accès au planning.");
            }

            if (!System.IO.File.Exists(_file))
            {
                return new PlanningResponse(false, null);
            }

            await using var stream = System.IO.File.OpenRead(_file);
            using JsonDocument doc = await JsonDocument.ParseAsync(stream).ConfigureAwait(false);
            return new PlanningResponse(true, doc.RootElement.Clone());
        }
        finally
        {
            Lock.Release();
        }
    }

    /// <summary>Ce que l'utilisateur connecté peut faire : voir le planning (allowed), le modifier (admin).</summary>
    [HttpGet("Me")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<ActionResult<MeResponse>> GetMe()
    {
        Response.Headers.CacheControl = "no-store";
        bool admin = IsAdmin();
        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            return new MeResponse(admin || !IsBlocked(await ReadAccessAsync().ConfigureAwait(false)), admin);
        }
        finally
        {
            Lock.Release();
        }
    }

    /// <summary>Remplace le planning (administrateurs).</summary>
    /// <param name="plan">Le planning complet : un objet avec un tableau « events ».</param>
    /// <param name="migrate">true = reprise de l'ancien stockage : ne remplace jamais un planning déjà enregistré.</param>
    /// <param name="note">Ce qui a changé, en clair, pour le journal (facultatif).</param>
    [HttpPost]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult> SavePlanning([FromBody] JsonElement plan, [FromQuery] bool migrate = false, [FromQuery] string? note = null)
    {
        if (plan.ValueKind != JsonValueKind.Object
            || !plan.TryGetProperty("events", out JsonElement events)
            || events.ValueKind != JsonValueKind.Array)
        {
            return BadRequest("Planning invalide : un objet avec un tableau « events » est attendu.");
        }

        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            if (migrate && System.IO.File.Exists(_file))
            {
                return NoContent();
            }

            await WriteAtomicAsync(_file, plan.GetRawText()).ConfigureAwait(false);
            string text = migrate
                ? "Planning repris de l'ancien emplacement"
                : (string.IsNullOrWhiteSpace(note) ? "Planning modifié" : note);
            await AppendJournalAsync(text).ConfigureAwait(false);
        }
        finally
        {
            Lock.Release();
        }

        return NoContent();
    }

    /// <summary>La liste noire : les identifiants des utilisateurs privés de planning (administrateurs).</summary>
    [HttpGet("Access")]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<ActionResult<AccessData>> GetAccess()
    {
        Response.Headers.CacheControl = "no-store";
        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            return await ReadAccessAsync().ConfigureAwait(false);
        }
        finally
        {
            Lock.Release();
        }
    }

    /// <summary>Remplace la liste noire (administrateurs). Un administrateur garde toujours l'accès.</summary>
    [HttpPost("Access")]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<ActionResult> SaveAccess([FromBody] AccessData access)
    {
        var ids = (access?.Blocked ?? new List<string>())
            .Select(NormalizeId)
            .Where(x => x.Length > 0)
            .Distinct()
            .ToList();

        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            var before = (await ReadAccessAsync().ConfigureAwait(false)).Blocked ?? new List<string>();
            await WriteAtomicAsync(_accessFile, JsonSerializer.Serialize(new AccessData { Blocked = ids }, Json)).ConfigureAwait(false);

            var added = ids.Except(before).Select(UserName).ToList();
            var removed = before.Except(ids).Select(UserName).ToList();
            var parts = new List<string>();
            if (added.Count > 0)
            {
                parts.Add("accès retiré à " + string.Join(", ", added));
            }

            if (removed.Count > 0)
            {
                parts.Add("accès rendu à " + string.Join(", ", removed));
            }

            if (parts.Count > 0)
            {
                await AppendJournalAsync("Liste noire : " + string.Join(" ; ", parts)).ConfigureAwait(false);
            }
        }
        finally
        {
            Lock.Release();
        }

        return NoContent();
    }

    /// <summary>Le journal des modifications, du plus récent au plus ancien (administrateurs).</summary>
    [HttpGet("Journal")]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<ActionResult<List<JournalEntry>>> GetJournal()
    {
        Response.Headers.CacheControl = "no-store";
        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            var list = await ReadJournalAsync().ConfigureAwait(false);
            list.Reverse();
            return list;
        }
        finally
        {
            Lock.Release();
        }
    }

    /// <summary>Vide le journal (administrateurs). Le vidage lui-même y reste noté.</summary>
    [HttpDelete("Journal")]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<ActionResult> ClearJournal()
    {
        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
            await WriteAtomicAsync(_journalFile, "[]").ConfigureAwait(false);
            await AppendJournalAsync("Journal vidé").ConfigureAwait(false);
        }
        finally
        {
            Lock.Release();
        }

        return NoContent();
    }

    /* ---------- Utilitaires (appelés sous verrou) ---------- */

    private bool IsAdmin() => User.IsInRole(AdminRole);

    private string CurrentUserId() => NormalizeId(User.FindFirst(UserIdClaim)?.Value);

    private static string NormalizeId(string? id) => Guid.TryParse(id, out Guid g) ? g.ToString("N") : string.Empty;

    private string UserName(string id)
    {
        try
        {
            if (Guid.TryParse(id, out Guid g))
            {
                var u = _userManager.GetUserById(g);
                if (u != null)
                {
                    return u.Username;
                }
            }
        }
        catch (Exception)
        {
            // utilisateur introuvable : nom générique
        }

        return "utilisateur supprimé";
    }

    private bool IsBlocked(AccessData access)
    {
        string me = CurrentUserId();
        return me.Length > 0 && access.Blocked != null && access.Blocked.Contains(me);
    }

    private async Task<AccessData> ReadAccessAsync()
    {
        if (!System.IO.File.Exists(_accessFile))
        {
            return new AccessData();
        }

        try
        {
            await using var stream = System.IO.File.OpenRead(_accessFile);
            var d = await JsonSerializer.DeserializeAsync<AccessData>(stream, Json).ConfigureAwait(false) ?? new AccessData();
            d.Blocked = (d.Blocked ?? new List<string>()).Select(NormalizeId).Where(x => x.Length > 0).Distinct().ToList();
            return d;
        }
        catch (JsonException)
        {
            return new AccessData();
        }
    }

    private async Task<List<JournalEntry>> ReadJournalAsync()
    {
        if (!System.IO.File.Exists(_journalFile))
        {
            return new List<JournalEntry>();
        }

        try
        {
            await using var stream = System.IO.File.OpenRead(_journalFile);
            return await JsonSerializer.DeserializeAsync<List<JournalEntry>>(stream, Json).ConfigureAwait(false) ?? new List<JournalEntry>();
        }
        catch (JsonException)
        {
            return new List<JournalEntry>();
        }
    }

    private async Task AppendJournalAsync(string text)
    {
        var list = await ReadJournalAsync().ConfigureAwait(false);
        string id = CurrentUserId();
        string clean = text.Replace('\r', ' ').Replace('\n', ' ').Trim();
        if (clean.Length > 400)
        {
            clean = clean.Substring(0, 400) + "…";
        }

        list.Add(new JournalEntry
        {
            At = DateTime.UtcNow.ToString("o", System.Globalization.CultureInfo.InvariantCulture),
            UserId = id,
            User = id.Length > 0 ? UserName(id) : "serveur",
            Text = clean
        });
        if (list.Count > JournalMax)
        {
            list.RemoveRange(0, list.Count - JournalMax);
        }

        await WriteAtomicAsync(_journalFile, JsonSerializer.Serialize(list, Json)).ConfigureAwait(false);
    }

    private static async Task WriteAtomicAsync(string file, string content)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(file)!);
        string tmp = file + ".tmp";
        await System.IO.File.WriteAllTextAsync(tmp, content, Utf8).ConfigureAwait(false);
        System.IO.File.Move(tmp, file, true);
    }

    /// <summary>Réponse de GET /Jellyflix/Planning.</summary>
    public sealed record PlanningResponse(
        [property: JsonPropertyName("exists")] bool Exists,
        [property: JsonPropertyName("plan")] JsonElement? Plan);

    /// <summary>Réponse de GET /Jellyflix/Planning/Me.</summary>
    public sealed record MeResponse(
        [property: JsonPropertyName("allowed")] bool Allowed,
        [property: JsonPropertyName("admin")] bool Admin);

    /// <summary>Liste noire : utilisateurs privés de planning.</summary>
    public sealed class AccessData
    {
        [JsonPropertyName("blocked")]
        public List<string>? Blocked { get; set; } = new();
    }

    /// <summary>Une ligne du journal.</summary>
    public sealed class JournalEntry
    {
        [JsonPropertyName("at")]
        public string At { get; set; } = string.Empty;

        [JsonPropertyName("userId")]
        public string UserId { get; set; } = string.Empty;

        [JsonPropertyName("user")]
        public string User { get; set; } = string.Empty;

        [JsonPropertyName("text")]
        public string Text { get; set; } = string.Empty;
    }
}
