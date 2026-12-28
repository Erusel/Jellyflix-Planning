using System.IO;
using System.Text;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Threading;
using System.Threading.Tasks;
using MediaBrowser.Common.Api;
using MediaBrowser.Common.Configuration;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;

namespace Jellyflix.Planning.Api;

/// <summary>
/// Stockage du planning des séances : un fichier JSON dans le dossier de configuration des plugins
/// (plugins/configurations/Jellyflix.Planning.json). Lecture : utilisateurs connectés.
/// Écriture : administrateurs.
/// </summary>
[ApiController]
[Route("Jellyflix/Planning")]
[Authorize]
public sealed class PlanningController : ControllerBase
{
    private static readonly SemaphoreSlim Lock = new(1, 1);
    private static readonly UTF8Encoding Utf8 = new(false);

    private readonly string _file;

    public PlanningController(IApplicationPaths applicationPaths)
    {
        _file = Path.Combine(applicationPaths.PluginConfigurationsPath, "Jellyflix.Planning.json");
    }

    /// <summary>Le planning enregistré (exists = false s'il n'y en a pas encore).</summary>
    [HttpGet]
    [ProducesResponseType(StatusCodes.Status200OK)]
    public async Task<ActionResult<PlanningResponse>> GetPlanning()
    {
        Response.Headers.CacheControl = "no-store";
        await Lock.WaitAsync().ConfigureAwait(false);
        try
        {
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

    /// <summary>Remplace le planning (administrateurs).</summary>
    /// <param name="plan">Le planning complet : un objet avec un tableau « events ».</param>
    /// <param name="migrate">true = reprise de l'ancien stockage : ne remplace jamais un planning déjà enregistré.</param>
    [HttpPost]
    [Authorize(Policy = Policies.RequiresElevation)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public async Task<ActionResult> SavePlanning([FromBody] JsonElement plan, [FromQuery] bool migrate = false)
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

            Directory.CreateDirectory(Path.GetDirectoryName(_file)!);
            string tmp = _file + ".tmp";
            await System.IO.File.WriteAllTextAsync(tmp, plan.GetRawText(), Utf8).ConfigureAwait(false);
            System.IO.File.Move(tmp, _file, true);
        }
        finally
        {
            Lock.Release();
        }

        return NoContent();
    }

    /// <summary>Réponse de GET /Jellyflix/Planning.</summary>
    public sealed record PlanningResponse(
        [property: JsonPropertyName("exists")] bool Exists,
        [property: JsonPropertyName("plan")] JsonElement? Plan);
}
